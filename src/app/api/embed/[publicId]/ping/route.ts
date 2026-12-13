import { NextResponse } from 'next/server'
import { serviceDb } from '@/lib/db/server'
import { checkRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit'
import { embedFormFor } from '@/lib/forms/embed-route'
import { corsHeaders } from '@/lib/forms/website-embed'
import { logText } from '@/lib/forms/log'

export const runtime = 'nodejs'

/** A form's "last seen" is written at most this often. */
const PING_WRITE_EVERY_MS = 5 * 60_000

/**
 * POST /api/embed/:publicId/ping — the embed script is on a page of an
 * allowed site (sent once per page view with sendBeacon; no visitor
 * data, and the body is not read). Records when and on which site, so
 * the dashboard can say "Script detected on <site>". Always 204 with no
 * body: a site that isn't listed learns nothing, and nothing is stored
 * for it.
 */
export async function POST(request: Request, { params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params
  const limit = checkRateLimit(`embed-ping:${getClientIp(request)}:${publicId}`, RATE_LIMITS.embedPing)
  if (!limit.success) return new NextResponse(null, { status: 204, headers: { Vary: 'Origin' } })
  try {
    const now = new Date()
    const found = await embedFormFor(request, publicId, now)
    if (!found) return new NextResponse(null, { status: 204, headers: { Vary: 'Origin' } })
    const stale = new Date(now.getTime() - PING_WRITE_EVERY_MS).toISOString()
    const { error } = await serviceDb()
      .from('forms')
      .update({ embed_last_seen_at: now.toISOString(), embed_last_seen_origin: found.origin })
      .eq('account_id', found.form.accountId)
      .eq('id', found.form.id)
      .or(`embed_last_seen_at.is.null,embed_last_seen_at.lt.${stale}`)
    if (error) throw new Error(error.message)
    return new NextResponse(null, { status: 204, headers: corsHeaders(found.origin) })
  } catch (err) {
    console.error(`[embed] ping for ${publicId} failed:`, logText(err))
    return new NextResponse(null, { status: 204, headers: { Vary: 'Origin' } })
  }
}
