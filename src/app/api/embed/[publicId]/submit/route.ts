import { after, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/db/server'
import { checkRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit'
import { readCappedBody } from '@/lib/whatsapp/webhook-body'
import { turnstileKeys, verifyTurnstile } from '@/lib/forms/turnstile'
import { acceptSubmission } from '@/lib/forms/accept-submission'
import { embedFormFor, embedReply, lookupEmbedForm } from '@/lib/forms/embed-route'
import { loadPublicForm } from '@/lib/forms/public-form'
import { originForLog, recordRejection, shouldRecord, type RejectionReason } from '@/lib/forms/rejections'
import { spamReason } from '@/lib/forms/submission'
import { corsHeaders, decodeEmbedBody, EMBED_MAX_BYTES, parseEmbedBody } from '@/lib/forms/website-embed'
import type { PublicForm } from '@/lib/forms/public-form'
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

/** Note a refusal for the dashboard, after the reply. */
function refuse(form: PublicForm, reason: RejectionReason, origin: string | null, ip: string) {
  const db = serviceDb()
  after(() =>
    recordRejection(db, { accountId: form.accountId, formId: form.id, publicId: form.publicId, method: 'script', reason, origin, ip }),
  )
}

/**
 * POST /api/embed/:publicId/submit — a submission from a website that
 * has the embed script (/embed.js). No session: the service client, with
 * account_id always taken from the form row.
 *
 * Order: per-IP + per-form rate limits, origin allowlist (CORS, echoed,
 * never "*"), size cap, body, paused form (a neutral { ok: true } that
 * stores nothing), captcha (when the form asks for it), then the shared
 * pipeline (acceptSubmission: quota, store or merge, CRM side after the
 * reply). Honeypot / too-fast hits are stored as spam and get the same
 * { ok: true }, so a bot learns nothing. Every refusal of a known form is
 * noted for the dashboard's "Blocked requests"; the reply stays generic.
 * Answers are never logged.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { publicId } = await params
  const ip = getClientIp(request)
  try {
    // Limits first, so a flood never reaches the database. The 429 carries no
    // CORS headers: the origin isn't checked yet.
    for (const [key, opts] of [
      [`embed-submit:${ip}:${publicId}`, RATE_LIMITS.embedSubmit],
      [`embed-submit-day:${ip}:${publicId}`, RATE_LIMITS.formSubmitDaily],
      [`embed-form:${publicId}`, RATE_LIMITS.embedFormBurst],
    ] as const) {
      const limit = checkRateLimit(key, opts)
      if (!limit.success) {
        const origin = request.headers.get('origin')
        // At most one lookup per form and site every few seconds, after the reply.
        if (shouldRecord(publicId, 'script', 'rate_limited', originForLog(origin))) {
          after(async () => {
            const db = serviceDb()
            const form = await loadPublicForm(db, publicId, new Date(), 'embed').catch(() => null)
            if (form) await recordRejection(db, { accountId: form.accountId, formId: form.id, publicId, method: 'script', reason: 'rate_limited', origin, ip })
          })
        }
        const retry = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000))
        return embedReply({ ok: false, code: 'rate_limited', retry_after_seconds: retry }, 429, null, { 'Retry-After': String(retry) })
      }
    }

    const found = await lookupEmbedForm(request, publicId)
    if (!found) return embedReply({ ok: false, code: 'forbidden' }, 403, null)
    if (!found.ok) {
      refuse(found.form, 'origin_not_allowed', found.origin, ip)
      return embedReply({ ok: false, code: 'forbidden' }, 403, null)
    }
    const { form, origin } = found

    const raw = await readCappedBody(request, EMBED_MAX_BYTES)
    if (raw === null) {
      refuse(form, 'too_large', origin, ip)
      return embedReply({ ok: false, code: 'too_large' }, 413, origin)
    }
    const decoded = decodeEmbedBody(raw, request.headers.get('content-type'))
    if (!decoded) {
      refuse(form, 'invalid_body', origin, ip)
      return embedReply({ ok: false, code: 'invalid_body' }, 400, origin)
    }

    // Paused (or past its close date / response cap): the site's own form
    // carries on as usual and nothing is stored.
    if (form.state !== 'open') {
      refuse(form, 'paused', origin, ip)
      return embedReply({ ok: true, reference: null }, 200, origin)
    }

    const input = parseEmbedBody(decoded)
    if (!input.fields.length && !input.honeypot) return embedReply({ ok: false, code: 'empty' }, 422, origin)

    const keys = turnstileKeys()
    if (form.settings.require_captcha && keys) {
      if (!input.captcha) return embedReply({ ok: false, code: 'captcha_required' }, 400, origin)
      if (!(await verifyTurnstile(input.captcha, ip, keys.secret))) return embedReply({ ok: false, code: 'captcha_failed' }, 400, origin)
    }

    const result = await acceptSubmission(serviceDb(), form, input, {
      ip,
      userAgent: request.headers.get('user-agent'),
      origin: 'embed',
    })
    if (result.status === 'paused') return embedReply({ ok: true, reference: null }, 200, origin)
    if (result.status === 'quota') return embedReply({ ok: false, code: 'quota_exceeded' }, 429, origin)
    const { stored } = result
    if (stored.spam && spamReason(input)) refuse(form, 'spam', origin, ip)
    // Same reply for spam, a first submit, a repeat and a merge.
    return embedReply({ ok: true, reference: stored.spam ? null : stored.reference }, 200, origin)
  } catch (err) {
    console.error(`[embed] submit to ${publicId} failed:`, logText(err))
    return embedReply({ ok: false, code: 'unexpected' }, 500, null)
  }
}
