import { after, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/db/server'
import { checkRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit'
import { readCappedBody } from '@/lib/whatsapp/webhook-body'
import { turnstileKeys, verifyTurnstile } from '@/lib/forms/turnstile'
import { ingestFormResponse, refreshMergedResponse } from '@/lib/forms/ingest-response'
import { embedQuotaExceeded, noteEmbedSubmission, storeEmbedSubmission } from '@/lib/forms/embed-submit'
import { embedFormFor, embedReply } from '@/lib/forms/embed-route'
import { corsHeaders, decodeEmbedBody, EMBED_MAX_BYTES, parseEmbedBody } from '@/lib/forms/website-embed'
import { logText } from '@/lib/forms/log'

export const runtime = 'nodejs'

type Ctx = { params: Promise<{ publicId: string }> }

/** OPTIONS — CORS preflight (a JSON post with Content-Type: application/json). */
export async function OPTIONS(request: Request, { params }: Ctx) {
  const { publicId } = await params
  // Preflights read the form too: limit them like dashboard reads, per IP.
  const limit = checkRateLimit(`embed-preflight:${getClientIp(request)}`, RATE_LIMITS.formsRead)
  if (!limit.success) return new NextResponse(null, { status: 429, headers: { Vary: 'Origin' } })
  try {
    const found = await embedFormFor(request, publicId)
    if (!found) return new NextResponse(null, { status: 403, headers: { Vary: 'Origin' } })
    return new NextResponse(null, { status: 204, headers: corsHeaders(found.origin) })
  } catch (err) {
    console.error(`[embed] preflight for ${publicId} failed:`, logText(err))
    return new NextResponse(null, { status: 500, headers: { Vary: 'Origin' } })
  }
}

/**
 * POST /api/embed/:publicId/submit — a submission from a website that
 * has the embed script (/embed.js). No session: the service client, with
 * account_id always taken from the form row.
 *
 * Order: per-IP + per-form rate limits, origin allowlist (CORS, echoed,
 * never "*"), size cap, body, paused form (a neutral { ok: true } that
 * stores nothing), captcha (when the form asks for it), the workspace's
 * monthly quota, store (a repeat of a submission id merges into the
 * first). Honeypot / too-fast hits are stored as spam and get the same
 * { ok: true }, so a bot learns nothing. The CRM side runs in after().
 * Answers are never logged.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { publicId } = await params
  try {
    // Limits first, so a flood never reaches the database. The 429 carries no
    // CORS headers: the origin isn't checked yet.
    const ip = getClientIp(request)
    for (const [key, opts] of [
      [`embed-submit:${ip}:${publicId}`, RATE_LIMITS.embedSubmit],
      [`embed-submit-day:${ip}:${publicId}`, RATE_LIMITS.formSubmitDaily],
      [`embed-form:${publicId}`, RATE_LIMITS.embedFormBurst],
    ] as const) {
      const limit = checkRateLimit(key, opts)
      if (!limit.success) {
        const retry = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000))
        return embedReply({ ok: false, code: 'rate_limited', retry_after_seconds: retry }, 429, null, { 'Retry-After': String(retry) })
      }
    }

    const found = await embedFormFor(request, publicId)
    if (!found) return embedReply({ ok: false, code: 'forbidden' }, 403, null)
    const { form, origin } = found

    const raw = await readCappedBody(request, EMBED_MAX_BYTES)
    if (raw === null) return embedReply({ ok: false, code: 'too_large' }, 413, origin)
    const decoded = decodeEmbedBody(raw, request.headers.get('content-type'))
    if (!decoded) return embedReply({ ok: false, code: 'invalid_body' }, 400, origin)

    // Paused (or past its close date / response cap): the site's own form
    // carries on as usual and nothing is stored.
    if (form.state !== 'open') return embedReply({ ok: true, reference: null }, 200, origin)

    const input = parseEmbedBody(decoded)
    if (!input.fields.length && !input.honeypot) return embedReply({ ok: false, code: 'empty' }, 422, origin)

    const keys = turnstileKeys()
    if (form.settings.require_captcha && keys) {
      if (!input.captcha) return embedReply({ ok: false, code: 'captcha_required' }, 400, origin)
      if (!(await verifyTurnstile(input.captcha, ip, keys.secret))) return embedReply({ ok: false, code: 'captcha_failed' }, 400, origin)
    }

    const db = serviceDb()
    if (await embedQuotaExceeded(db, form.accountId)) {
      console.warn(`[embed] account ${form.accountId} is over its monthly website-form quota`)
      return embedReply({ ok: false, code: 'quota_exceeded' }, 429, origin)
    }

    const stored = await storeEmbedSubmission(db, form, input, {
      ip,
      userAgent: request.headers.get('user-agent'),
    })
    const id = stored.id
    if (stored.created) noteEmbedSubmission(form.accountId)
    if (stored.created && !stored.spam) {
      after(async () => {
        const result = await ingestFormResponse(db, form.accountId, id)
        if (result.status === 'failed') console.warn(`[embed] response ${id} will be retried: ${result.error}`)
      })
    } else if (stored.merged) {
      after(async () => {
        const result = await refreshMergedResponse(db, form.accountId, id)
        if (result.status === 'failed') console.warn(`[embed] merged response ${id} not refreshed: ${result.error}`)
      })
    }
    // Same reply for spam, a first submit, a repeat and a merge.
    return embedReply({ ok: true, reference: stored.spam ? null : stored.reference }, 200, origin)
  } catch (err) {
    console.error(`[embed] submit to ${publicId} failed:`, logText(err))
    return embedReply({ ok: false, code: 'unexpected' }, 500, null)
  }
}
