import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { isSameOrigin } from '@/lib/api/same-origin'
import { crossOriginRefused } from '@/lib/meta/route-helpers'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { getT } from '@/lib/i18n/translate'
import { websiteFormTitles } from '@/lib/forms/responses-api'
import {
  accountCurrency,
  dealTarget,
  formLeadsWithoutDeal,
  openFormLeadDeal,
  profileIdsByUser,
} from '@/lib/forms/form-deal'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Leads one import opens deals for; the button stays while more are left. */
const MAX_IMPORT = 500

/**
 * GET /api/deals/form-leads — how many website-form leads have no deal
 * yet (the Deals page's "Import form leads" button). Any member.
 */
export async function GET() {
  try {
    const { db, accountId, userId } = await getCurrentAccount()
    const limit = checkRateLimit(`deals-form-leads:${userId}`, RATE_LIMITS.formsRead)
    if (!limit.success) return rateLimitResponse(limit)
    const pending = await formLeadsWithoutDeal(db, accountId, 10_000)
    return NextResponse.json({ pending: pending.length }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * POST /api/deals/form-leads {pipelineId, stageId?} — open a deal for
 * each website-form lead that has none, oldest first, up to MAX_IMPORT,
 * in that pipeline (its first stage unless `stageId` is one of its
 * stages). Agents and up, like adding a deal by hand. Runs as the
 * signed-in member (RLS) and filters by account_id.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return crossOriginRefused()
  try {
    const { db, accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit(`deals-form-leads-import:${userId}`, RATE_LIMITS.leadsExport)
    if (!limit.success) return rateLimitResponse(limit)
    const t = getT('Pipelines.formLeads')

    const body = (await request.json().catch(() => null)) as { pipelineId?: unknown; stageId?: unknown } | null
    const pipelineId = typeof body?.pipelineId === 'string' && UUID.test(body.pipelineId) ? body.pipelineId : null
    const stageId = typeof body?.stageId === 'string' && UUID.test(body.stageId) ? body.stageId : null
    if (!pipelineId) return NextResponse.json({ error: t('errors.noPipeline') }, { status: 400 })

    const target = await dealTarget(db, accountId, { pipelineId, stageId })
    if (!target || target.pipelineId !== pipelineId) {
      return NextResponse.json({ error: t('errors.noPipeline') }, { status: 400 })
    }

    const leads = await formLeadsWithoutDeal(db, accountId, MAX_IMPORT + 1)
    const batch = leads.slice(0, MAX_IMPORT)
    const [currency, profileIds, formTitles] = await Promise.all([
      accountCurrency(db, accountId),
      profileIdsByUser(db, accountId, batch.map((l) => l.assigned_to)),
      websiteFormTitles(db, accountId, batch.map((l) => l.website_form_id)),
    ])

    let created = 0
    let failed = 0
    for (const lead of batch) {
      try {
        const r = await openFormLeadDeal(db, accountId, lead, {
          target,
          userId,
          currency,
          formTitle: lead.website_form_id ? (formTitles.get(lead.website_form_id) ?? null) : null,
          profileIds,
        })
        if (r.status === 'created') created++
      } catch (err) {
        failed++
        console.warn(`[deals] form lead ${lead.id} import failed:`, err instanceof Error ? err.message : 'unknown')
      }
    }
    return NextResponse.json({ created, failed, more: leads.length > MAX_IMPORT })
  } catch (err) {
    return toErrorResponse(err)
  }
}
