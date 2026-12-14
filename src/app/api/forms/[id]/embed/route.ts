import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole } from '@/lib/auth/account'
import { canEditSettings } from '@/lib/auth/roles'
import { isSameOrigin } from '@/lib/api/same-origin'
import { crossOriginRefused } from '@/lib/meta/route-helpers'
import { serviceDb } from '@/lib/db/server'
import { checkRateLimit, getClientIp, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadPublicForm } from '@/lib/forms/public-form'
import { monthlyEmbedQuota, WEBSITE_ORIGINS } from '@/lib/forms/embed-submit'
import { acceptSubmission } from '@/lib/forms/accept-submission'
import { MAX_INGEST_ATTEMPTS } from '@/lib/forms/ingest-response'
import { detectedFields, parseEmbedBody, testSubmissionFields } from '@/lib/forms/website-embed'
import { formsError, formsErrorResponse, readJson, UUID } from '@/lib/forms/route-helpers'
import { WEBHOOK_MAX_FIELDS } from '@/lib/forms/webhook'

export const runtime = 'nodejs'

type Ctx = { params: Promise<{ id: string }> }

interface LastRow {
  origin: string
  submitted_at: string
  page_url: string | null
  status: string
  spam_reason: string | null
  is_test: boolean | null
}

interface RejectionRow {
  at: string
  method: string
  reason: string
  origin: string | null
}

interface FailedRow {
  id: string
  reference: string | null
  ingest_error: string | null
  ingest_attempts: number
  submitted_at: string
}

function siteOf(url: string | null): string | null {
  if (!url) return null
  try {
    return new URL(url).host
  } catch {
    return null
  }
}

/** Responses read for the field mapping table. */
const MAPPING_SAMPLE = 50

/**
 * GET /api/forms/:id/embed — the website form's live status for the
 * "Embed on website" tab. Any member (RLS):
 *   - detected: when and on which site the script last pinged
 *   - last: the latest submission (when, site, spam, test)
 *   - fields: the fields recent real submissions carried (mapping table)
 *   - failures: responses whose CRM step failed or is overdue
 *   - quota: this month's website-form submissions of the workspace
 *   - events: the form's audit log (admins and owners only)
 *   - rejections: the last refused requests and why (admins and owners)
 *   - webhook: whether the form has a server secret, and since when (admins
 *     and owners; never the secret, which only exists when it is made)
 */
export async function GET(_request: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const { db, accountId, userId, role } = await getCurrentAccount()
    const limit = checkRateLimit(`forms-read:${userId}`, RATE_LIMITS.formsRead)
    if (!limit.success) return rateLimitResponse(limit)
    if (!UUID.test(id)) return formsError('notFound', 404)

    const monthStart = `${new Date().toISOString().slice(0, 7)}-01T00:00:00.000Z`
    const admin = canEditSettings(role)
    const [formRes, lastRes, sampleRes, failedRes, usedRes, eventsRes, rejectionsRes, secretRes] = await Promise.all([
      db
        .from('forms')
        .select('embed_last_seen_at, embed_last_seen_origin, embed_last_rejected_at, embed_last_rejected_reason')
        .eq('account_id', accountId)
        .eq('id', id)
        .is('deleted_at', null)
        .maybeSingle<{
          embed_last_seen_at: string | null
          embed_last_seen_origin: string | null
          embed_last_rejected_at: string | null
          embed_last_rejected_reason: string | null
        }>(),
      db
        .from('form_responses')
        .select('origin, submitted_at, page_url, status, spam_reason, is_test')
        .eq('account_id', accountId)
        .eq('form_id', id)
        .in('origin', [...WEBSITE_ORIGINS])
        .order('submitted_at', { ascending: false })
        .limit(1),
      db
        .from('form_responses')
        .select('schema_snapshot')
        .eq('account_id', accountId)
        .eq('form_id', id)
        .in('origin', [...WEBSITE_ORIGINS])
        .eq('status', 'new')
        .eq('is_test', false)
        .order('submitted_at', { ascending: false })
        .limit(MAPPING_SAMPLE),
      db
        .from('form_responses')
        .select('id, reference, ingest_error, ingest_attempts, submitted_at')
        .eq('account_id', accountId)
        .eq('form_id', id)
        .eq('status', 'new')
        .is('ingested_at', null)
        .not('ingest_error', 'is', null)
        .order('submitted_at', { ascending: false })
        .limit(20),
      db
        .from('form_responses')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId)
        .in('origin', [...WEBSITE_ORIGINS])
        .gte('submitted_at', monthStart),
      admin
        ? db
            .from('form_audit_events')
            .select('action, actor_id, details, created_at')
            .eq('account_id', accountId)
            .eq('form_id', id)
            .order('created_at', { ascending: false })
            .limit(20)
        : Promise.resolve({ data: [] }),
      admin
        ? db
            .from('form_rejections')
            .select('at, method, reason, origin')
            .eq('account_id', accountId)
            .eq('form_id', id)
            .order('at', { ascending: false })
            .limit(50)
        : Promise.resolve({ data: [] }),
      // Members can't read the secrets table at all: the service role, scoped by account and form.
      admin
        ? serviceDb()
            .from('form_webhook_secrets')
            .select('created_at')
            .eq('account_id', accountId)
            .eq('form_id', id)
            .maybeSingle<{ created_at: string }>()
        : Promise.resolve({ data: null }),
    ])
    if (formRes.error) throw new Error(formRes.error.message)
    if (!formRes.data) return formsError('notFound', 404)
    const last = ((lastRes.data ?? []) as LastRow[])[0] ?? null
    const failed = (failedRes.data ?? []) as FailedRow[]
    return NextResponse.json(
      {
        detected: formRes.data.embed_last_seen_at
          ? { at: formRes.data.embed_last_seen_at, origin: formRes.data.embed_last_seen_origin }
          : null,
        lastRejected: formRes.data.embed_last_rejected_at
          ? { at: formRes.data.embed_last_rejected_at, reason: formRes.data.embed_last_rejected_reason }
          : null,
        last: last
          ? {
              via: last.origin === 'webhook' ? 'webhook' : 'script',
              at: last.submitted_at,
              site: siteOf(last.page_url),
              spam: last.status === 'spam',
              spam_reason: last.spam_reason,
              test: Boolean(last.is_test),
            }
          : null,
        fields: detectedFields(((sampleRes.data ?? []) as { schema_snapshot: unknown }[]).map((r) => r.schema_snapshot)),
        failures: failed.map((r) => ({
          id: r.id,
          reference: r.reference,
          error: r.ingest_error,
          gaveUp: r.ingest_attempts >= MAX_INGEST_ATTEMPTS,
          at: r.submitted_at,
        })),
        quota: { used: usedRes.count ?? 0, limit: monthlyEmbedQuota() },
        events: (eventsRes.data ?? []) as unknown[],
        rejections: ((rejectionsRes.data ?? []) as RejectionRow[]).map((r) => ({
          at: r.at,
          method: r.method,
          reason: r.reason,
          origin: r.origin,
        })),
        webhook: admin ? { hasSecret: Boolean(secretRes.data), createdAt: secretRes.data?.created_at ?? null } : null,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (err) {
    return formsErrorResponse(err, 'embed status')
  }
}

/**
 * POST /api/forms/:id/embed {method?: 'script' | 'webhook'} — "Send test
 * submission": stores a clearly marked test submission (is_test, a test
 * name and example.com address, no phone so no contact is made) through
 * the same pipeline as the website or server would (acceptSubmission):
 * same mapping, lead, deal, automations. Admins and owners; the form must
 * be a live website form of this workspace.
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

    const body = (await readJson(request)) as { method?: unknown } | undefined
    const webhook = body?.method === 'webhook'
    const input = parseEmbedBody({ fields: testSubmissionFields(form.settings.embed_preset), utm: { utm_source: 'crm-test' } })
    const result = await acceptSubmission(service, form, input, {
      ip: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
      test: true,
      origin: webhook ? 'webhook' : 'embed',
      ...(webhook ? { skipSpam: true, maxFields: WEBHOOK_MAX_FIELDS } : {}),
    })
    if (result.status === 'paused') return formsError('embedClosed', 409)
    if (result.status === 'quota') return formsError('embedQuota', 429)
    const { stored } = result
    return NextResponse.json({ ok: true, response_id: stored.id, reference: stored.reference }, { status: 201 })
  } catch (err) {
    return formsErrorResponse(err, 'embed test')
  }
}
