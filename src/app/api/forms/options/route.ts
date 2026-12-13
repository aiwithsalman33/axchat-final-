import { NextResponse } from 'next/server'
import { requireRole } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadEditorOptions } from '@/lib/forms/editor-options'
import { formsErrorResponse } from '@/lib/forms/route-helpers'

/**
 * GET /api/forms/options — the pickers a new form's CRM settings need
 * (custom fields, tags, members, pipelines), for the "New website form"
 * wizard, before the form exists. Admins and owners (who create forms).
 */
export async function GET() {
  try {
    const { db, accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`forms-read:${userId}`, RATE_LIMITS.formsRead)
    if (!limit.success) return rateLimitResponse(limit)
    const options = await loadEditorOptions(db, accountId)
    return NextResponse.json(options, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (err) {
    return formsErrorResponse(err, 'options')
  }
}
