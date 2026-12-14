import { NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth/account'
import { isSameOrigin } from '@/lib/api/same-origin'
import { crossOriginRefused } from '@/lib/meta/route-helpers'
import { serviceDb } from '@/lib/db/server'
import { isUniqueViolation } from '@/lib/contacts/dedupe'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { newPublicId } from '@/lib/forms/schema'
import { auditFormEvent } from '@/lib/forms/form-audit'
import { formsError, formsErrorResponse, UUID } from '@/lib/forms/route-helpers'

/**
 * POST /api/forms/:id/rotate — give a website form a new public id. Every
 * snippet with the old id stops working at once (its submissions are
 * refused like an unknown form); paste the new snippet. Admins and
 * owners. The form is checked through RLS, then changed with the service
 * role (members have no UPDATE grant on public_id).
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

    for (let attempt = 0; attempt < 3; attempt++) {
      const publicId = newPublicId()
      const { data, error: updateError } = await serviceDb()
        .from('forms')
        .update({ public_id: publicId, embed_last_seen_at: null, embed_last_seen_origin: null })
        .eq('account_id', accountId)
        .eq('id', id)
        .select('public_id')
        .maybeSingle<{ public_id: string }>()
      if (!updateError && data) {
        await auditFormEvent({ accountId, formId: id, actorId: userId, action: 'rotate', details: { target: 'public_id' } })
        return NextResponse.json({ public_id: data.public_id })
      }
      if (!isUniqueViolation(updateError)) throw new Error(updateError?.message ?? 'rotate failed')
    }
    throw new Error('public id clash')
  } catch (err) {
    return formsErrorResponse(err, 'rotate')
  }
}
