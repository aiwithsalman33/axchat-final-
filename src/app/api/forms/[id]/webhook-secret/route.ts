import { NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth/account'
import { isSameOrigin } from '@/lib/api/same-origin'
import { crossOriginRefused } from '@/lib/meta/route-helpers'
import { serviceDb } from '@/lib/db/server'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { auditFormEvent } from '@/lib/forms/form-audit'
import { formsError, formsErrorResponse, UUID } from '@/lib/forms/route-helpers'
import { generateWebhookSecret } from '@/lib/forms/webhook'

/**
 * POST /api/forms/:id/webhook-secret — make (or replace) a website form's
 * webhook secret and return it ONCE. Only its SHA-256 hash is stored; a
 * replaced secret stops working at once. Admins and owners; the form is
 * checked through RLS (own workspace, website form), then the secret is
 * written with the service role (members have no access to the table).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return crossOriginRefused()
  try {
    const { id } = await params
    const { db, accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`forms-write:${userId}`, RATE_LIMITS.formsWrite)
    if (!limit.success) return rateLimitResponse(limit)
    if (!UUID.test(id)) return formsError('notFound', 404)

    const { data: own, error } = await db
      .from('forms')
      .select('id, kind')
      .eq('account_id', accountId)
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle<{ id: string; kind: string }>()
    if (error) throw new Error(error.message)
    if (!own) return formsError('notFound', 404)
    if (own.kind !== 'embed') return formsError('invalidBody', 400)

    const { secret, hash } = generateWebhookSecret()
    const createdAt = new Date().toISOString()
    const { error: writeError } = await serviceDb()
      .from('form_webhook_secrets')
      .upsert({ form_id: id, account_id: accountId, secret_hash: hash, created_by: userId, created_at: createdAt }, { onConflict: 'form_id' })
    if (writeError) throw new Error(writeError.message)
    await auditFormEvent({ accountId, formId: id, actorId: userId, action: 'rotate', details: { target: 'secret' } })
    return NextResponse.json({ secret, created_at: createdAt }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return formsErrorResponse(err, 'webhook secret')
  }
}
