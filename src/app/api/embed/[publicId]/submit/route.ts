import { after, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/db/server'
import { checkRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit'
import { readCappedBody } from '@/lib/whatsapp/webhook-body'
import { loadPublicForm } from '@/lib/forms/public-form'
import { turnstileKeys, verifyTurnstile } from '@/lib/forms/turnstile'
import { ingestFormResponse } from '@/lib/forms/ingest-response'
import { storeEmbedSubmission } from '@/lib/forms/embed-submit'
import {
  corsHeaders,
  decodeEmbedBody,
  EMBED_MAX_BYTES,
  isAllowedOrigin,
  parseEmbedBody,
} from '@/lib/forms/website-embed'
import { logText } from '@/lib/forms/log'

export const runtime = 'nodejs'

type Ctx = { params: Promise<{ publicId: string }> }

function reply(body: Record<string, unknown>, status: number, origin: string | null, extra: Record<string, string> = {}) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...(origin ? corsHeaders(origin) : { Vary: 'Origin' }), ...extra },
  })
}

/**
 * The form (embed kind only) and whether this request's Origin may post
 * to it. A form that doesn't exist and a site that isn't listed look the
 * same from outside: 403.
 */
async function formFor(request: Request, publicId: string) {
  const origin = request.headers.get('origin')
  const form = await loadPublicForm(serviceDb(), publicId, new Date(), 'embed')
  if (!form || !isAllowedOrigin(origin, form.settings.allowed_origins)) return { form: null, origin: null }
  return { form, origin: origin.trim().toLowerCase() }
}

/** OPTIONS — CORS preflight (a JSON post with Content-Type: application/json). */
export async function OPTIONS(request: Request, { params }: Ctx) {
  const { publicId } = await params
  // Preflights read the form too: limit them like dashboard reads, per IP.
  const limit = checkRateLimit(`embed-preflight:${getClientIp(request)}`, RATE_LIMITS.formsRead)
  if (!limit.success) return new NextResponse(null, { status: 429, headers: { Vary: 'Origin' } })
  try {
    const { form, origin } = await formFor(request, publicId)
    if (!form || !origin) return new NextResponse(null, { status: 403, headers: { Vary: 'Origin' } })
    return new NextResponse(null, { status: 204, headers: corsHeaders(origin) })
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
 * Order: per-IP + form rate limits, origin allowlist (CORS, echoed,
 * never "*"), size cap, body, form open, captcha (when the form asks for
 * it), store (idempotent by submission_id). Honeypot / too-fast hits are
 * stored as spam and get the same { ok: true }, so a bot learns nothing.
 * The CRM side (lead, contact, deal, automations, webhooks) runs in
 * after(). Answers are never logged.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { publicId } = await params
  try {
    // Limits first, so a flood never reaches the database. The 429 carries no
    // CORS headers: the origin isn't checked yet.
    const ip = getClientIp(request)
    for (const [bucket, opts] of [
      ['embed-submit', RATE_LIMITS.formSubmit],
      ['embed-submit-day', RATE_LIMITS.formSubmitDaily],
    ] as const) {
      const limit = checkRateLimit(`${bucket}:${ip}:${publicId}`, opts)
      if (!limit.success) {
        const retry = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000))
        return reply({ ok: false, code: 'rate_limited', retry_after_seconds: retry }, 429, null, { 'Retry-After': String(retry) })
      }
    }

    const { form, origin } = await formFor(request, publicId)
    if (!form || !origin) return reply({ ok: false, code: 'forbidden' }, 403, null)

    const raw = await readCappedBody(request, EMBED_MAX_BYTES)
    if (raw === null) return reply({ ok: false, code: 'too_large' }, 413, origin)
    const decoded = decodeEmbedBody(raw, request.headers.get('content-type'))
    if (!decoded) return reply({ ok: false, code: 'invalid_body' }, 400, origin)
    const input = parseEmbedBody(decoded)

    if (form.state !== 'open') return reply({ ok: false, code: 'closed', state: form.state }, 410, origin)
    if (!input.fields.length && !input.honeypot) return reply({ ok: false, code: 'empty' }, 422, origin)

    const keys = turnstileKeys()
    if (form.settings.require_captcha && keys) {
      if (!input.captcha) return reply({ ok: false, code: 'captcha_required' }, 400, origin)
      if (!(await verifyTurnstile(input.captcha, ip, keys.secret))) return reply({ ok: false, code: 'captcha_failed' }, 400, origin)
    }

    const db = serviceDb()
    const stored = await storeEmbedSubmission(db, form, input, {
      ip,
      userAgent: request.headers.get('user-agent'),
    })
    if (stored.created && !stored.spam) {
      const id = stored.id
      after(async () => {
        const result = await ingestFormResponse(db, form.accountId, id)
        if (result.status === 'failed') console.warn(`[embed] response ${id} will be retried: ${result.error}`)
      })
    }
    // Same reply for spam, a first submit and a repeat of the same submission id.
    return reply({ ok: true, reference: stored.spam ? null : stored.reference }, 200, origin)
  } catch (err) {
    console.error(`[embed] submit to ${publicId} failed:`, logText(err))
    return reply({ ok: false, code: 'unexpected' }, 500, null)
  }
}
