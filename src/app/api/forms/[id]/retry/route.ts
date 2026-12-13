import { after, NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth/account'
import { isSameOrigin } from '@/lib/api/same-origin'
import { crossOriginRefused } from '@/lib/meta/route-helpers'
import { serviceDb } from '@/lib/db/server'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { ingestFormResponse } from '@/lib/forms/ingest-response'
import { auditFormEvent } from '@/lib/forms/form-audit'
import { formsError, formsErrorResponse, readJson, UUID } from '@/lib/forms/route-helpers'
import { logText } from '@/lib/forms/log'

/** Responses one retry picks up; the button stays while more are left. */
const MAX_RETRY = 50

/**
 * POST /api/forms/:id/retry {response_id?} — try the CRM step again for
 * this form's responses that failed (or gave up after the cron's
 * attempts), or just the one response given: resets
 * their attempt count and ingests them now. Agents and up (they work the
 * responses). Read and reset through RLS, by account_id; the ingest runs
 * as the service role, as always.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return crossOriginRefused()
  try {
    const { id } = await params
    const { db, accountId, userId } = await requireRole('agent')
    const limit = checkRateLimit(`forms-write:${userId}`, RATE_LIMITS.formsWrite)
    if (!limit.success) return rateLimitResponse(limit)
    if (!UUID.test(id)) return formsError('notFound', 404)
    const body = (await readJson(request)) as { response_id?: unknown } | undefined
    const one = body?.response_id
    if (one !== undefined && (typeof one !== 'string' || !UUID.test(one))) return formsError('invalidBody', 400)

    let query = db
      .from('form_responses')
      .select('id')
      .eq('account_id', accountId)
      .eq('form_id', id)
    if (one) query = query.eq('id', one)
    const { data, error } = await query
      .eq('status', 'new')
      .is('ingested_at', null)
      .not('ingest_error', 'is', null)
      .order('submitted_at', { ascending: true })
      .limit(MAX_RETRY + 1)
    if (error) throw new Error(error.message)
    const ids = ((data ?? []) as { id: string }[]).map((r) => r.id)
    const batch = ids.slice(0, MAX_RETRY)
    if (!batch.length) return NextResponse.json({ retried: 0, more: false })

    const service = serviceDb()
    const { error: resetError } = await service
      .from('form_responses')
      .update({ ingest_attempts: 0, ingest_error: null })
      .eq('account_id', accountId)
      .eq('form_id', id)
      .in('id', batch)
      .is('ingested_at', null)
    if (resetError) throw new Error(resetError.message)
    await auditFormEvent({ accountId, formId: id, actorId: userId, action: 'retry', details: { count: batch.length } })

    after(async () => {
      for (const responseId of batch) {
        const result = await ingestFormResponse(service, accountId, responseId).catch((err: unknown) => {
          console.warn(`[forms] retry of ${responseId} failed:`, logText(err))
          return null
        })
        if (result?.status === 'failed') console.warn(`[forms] retry of ${responseId} failed again: ${result.error}`)
      }
    })
    return NextResponse.json({ retried: batch.length, more: ids.length > MAX_RETRY })
  } catch (err) {
    return formsErrorResponse(err, 'retry')
  }
}
