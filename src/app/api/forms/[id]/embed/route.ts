import { after, NextResponse } from 'next/server'
import { getCurrentAccount, requireRole } from '@/lib/auth/account'
import { isSameOrigin } from '@/lib/api/same-origin'
import { crossOriginRefused } from '@/lib/meta/route-helpers'
import { serviceDb } from '@/lib/db/server'
import { checkRateLimit, getClientIp, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadPublicForm } from '@/lib/forms/public-form'
import { storeEmbedSubmission } from '@/lib/forms/embed-submit'
import { ingestFormResponse } from '@/lib/forms/ingest-response'
import { CONTACT_US_EXAMPLE, parseEmbedBody } from '@/lib/forms/website-embed'
import { formsError, formsErrorResponse, readJson, UUID } from '@/lib/forms/route-helpers'

export const runtime = 'nodejs'

type Ctx = { params: Promise<{ id: string }> }

interface LastRow {
  submitted_at: string
  page_url: string | null
  status: string
  spam_reason: string | null
}

function siteOf(url: string | null): string | null {
  if (!url) return null
  try {
    return new URL(url).host
  } catch {
    return null
  }
}

/**
 * GET /api/forms/:id/embed — the "last received" indicator of a website
 * embed form: when the latest submission arrived, from which site, and
 * whether it was held as spam. Any member (RLS).
 */
export async function GET(_request: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const { db, accountId, userId } = await getCurrentAccount()
    const limit = checkRateLimit(`forms-read:${userId}`, RATE_LIMITS.formsRead)
    if (!limit.success) return rateLimitResponse(limit)
    if (!UUID.test(id)) return formsError('notFound', 404)

    const { data, error } = await db
      .from('form_responses')
      .select('submitted_at, page_url, status, spam_reason')
      .eq('account_id', accountId)
      .eq('form_id', id)
      .eq('origin', 'embed')
      .order('submitted_at', { ascending: false })
      .limit(1)
    if (error) throw new Error(error.message)
    const last = ((data ?? []) as LastRow[])[0] ?? null
    return NextResponse.json(
      {
        last: last
          ? { at: last.submitted_at, site: siteOf(last.page_url), spam: last.status === 'spam', spam_reason: last.spam_reason }
          : null,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (err) {
    return formsErrorResponse(err, 'embed status')
  }
}

/**
 * POST /api/forms/:id/embed {fields?} — "Send test submission": stores a
 * submission exactly as the website would (same mapping, lead, contact,
 * deal, automations), without the origin and spam checks. Admins and
 * owners; the form must be a live embed form of this workspace.
 */
export async function POST(request: Request, { params }: Ctx) {
  if (!isSameOrigin(request)) return crossOriginRefused()
  try {
    const { id } = await params
    const { db, accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`forms-write:${userId}`, RATE_LIMITS.formsWrite)
    if (!limit.success) return rateLimitResponse(limit)
    if (!UUID.test(id)) return formsError('notFound', 404)

    // Through RLS first: the form must belong to the caller's workspace.
    const { data: own, error } = await db
      .from('forms')
      .select('public_id')
      .eq('account_id', accountId)
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle<{ public_id: string }>()
    if (error) throw new Error(error.message)
    if (!own) return formsError('notFound', 404)

    const service = serviceDb()
    const form = await loadPublicForm(service, own.public_id, new Date(), 'embed')
    if (!form || form.accountId !== accountId) return formsError('notFound', 404)
    if (form.state !== 'open') return formsError('embedClosed', 409)

    const body = (await readJson(request)) as { fields?: unknown } | undefined
    const fields =
      body?.fields && typeof body.fields === 'object' && !Array.isArray(body.fields)
        ? (body.fields as Record<string, unknown>)
        : CONTACT_US_EXAMPLE
    const input = parseEmbedBody({ fields, utm: { utm_source: 'crm-test' } })
    if (!input.fields.length) return formsError('invalidBody', 400)

    const stored = await storeEmbedSubmission(service, form, input, {
      ip: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
      trusted: true,
    })
    const responseId = stored.id
    after(async () => {
      const result = await ingestFormResponse(service, accountId, responseId)
      if (result.status === 'failed') console.warn(`[embed] test response ${responseId} will be retried: ${result.error}`)
    })
    return NextResponse.json({ ok: true, response_id: responseId, reference: stored.reference }, { status: 201 })
  } catch (err) {
    return formsErrorResponse(err, 'embed test')
  }
}
