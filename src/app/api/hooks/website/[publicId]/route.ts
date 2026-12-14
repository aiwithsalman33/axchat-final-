import { after, NextResponse } from 'next/server'
import { serviceDb } from '@/lib/db/server'
import { checkRateLimit, getClientIp, RATE_LIMITS } from '@/lib/rate-limit'
import { readCappedBody } from '@/lib/whatsapp/webhook-body'
import { acceptSubmission } from '@/lib/forms/accept-submission'
import { loadPublicForm, type PublicForm } from '@/lib/forms/public-form'
import { recordRejection, shouldRecord, type RejectionReason } from '@/lib/forms/rejections'
import { decodeEmbedBody } from '@/lib/forms/website-embed'
import { checkWebhookAuth, parseWebhookBody, readCredentials, WEBHOOK_MAX_BYTES, WEBHOOK_MAX_FIELDS } from '@/lib/forms/webhook'
import { logText } from '@/lib/forms/log'

export const runtime = 'nodejs'

type Ctx = { params: Promise<{ publicId: string }> }

const reply = (body: Record<string, unknown>, status: number, extra: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...extra } })

/** The same answer for a wrong id, a wrong secret, a paused or a deleted form. */
const unauthorized = () => reply({ ok: false, error: 'unauthorized' }, 401)

async function storedSecretHash(form: PublicForm): Promise<string | null> {
  const { data, error } = await serviceDb()
    .from('form_webhook_secrets')
    .select('secret_hash')
    .eq('account_id', form.accountId)
    .eq('form_id', form.id)
    .maybeSingle<{ secret_hash: string }>()
  if (error) throw new Error(error.message)
  return data?.secret_hash ?? null
}

function refuse(form: PublicForm, reason: RejectionReason, ip: string) {
  const db = serviceDb()
  after(() => recordRejection(db, { accountId: form.accountId, formId: form.id, publicId: form.publicId, method: 'webhook', reason, ip }))
}

/**
 * POST /api/hooks/website/:publicId — a website form's submission from
 * the business's own server (Node, PHP, Firebase, Zapier / Make / n8n …).
 * No browser, so no Origin or CORS: the form's secret proves the sender
 * (`Authorization: Bearer whsec_…` or `X-Webhook-Secret`, or an HMAC
 * signature with a timestamp; see src/lib/forms/webhook.ts).
 *
 * account_id always comes from the form row found by its public id; the
 * secret is checked against that form's own hash, so a secret works for
 * exactly one form in one workspace. A wrong id, a wrong secret, a paused
 * or deleted form all get the same 401; the real reason is noted for the
 * dashboard's "Blocked requests" (when the form exists).
 *
 * Then the same pipeline as the script (acceptSubmission): quota, store
 * (external_id makes it idempotent; a repeat within 24 h merges), and
 * the CRM side after the reply. No honeypot or timing checks (a server
 * has neither); size and rate limits apply. Field values are never logged.
 *
 * Replies: 200 { ok, response_id }, 400 { ok: false, error }, 401, 413, 429.
 */
export async function POST(request: Request, { params }: Ctx) {
  const { publicId } = await params
  const ip = getClientIp(request)
  try {
    for (const [key, opts] of [
      [`webhook:${ip}:${publicId}`, RATE_LIMITS.webhookSubmit],
      [`webhook-form:${publicId}`, RATE_LIMITS.embedFormBurst],
    ] as const) {
      const limit = checkRateLimit(key, opts)
      if (!limit.success) {
        if (shouldRecord(publicId, 'webhook', 'rate_limited', null)) {
          after(async () => {
            const db = serviceDb()
            const form = await loadPublicForm(db, publicId, new Date(), 'embed').catch(() => null)
            if (form) await recordRejection(db, { accountId: form.accountId, formId: form.id, publicId, method: 'webhook', reason: 'rate_limited', ip })
          })
        }
        const retry = Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000))
        return reply({ ok: false, error: 'rate_limited', retry_after_seconds: retry }, 429, { 'Retry-After': String(retry) })
      }
    }

    const creds = readCredentials(request.headers)
    const form = await loadPublicForm(serviceDb(), publicId, new Date(), 'embed')
    if (!form) return unauthorized()
    if (!creds) {
      refuse(form, 'bad_secret', ip)
      return unauthorized()
    }

    const raw = await readCappedBody(request, WEBHOOK_MAX_BYTES)
    if (raw === null) {
      refuse(form, 'too_large', ip)
      return reply({ ok: false, error: 'too_large' }, 413)
    }

    const auth = checkWebhookAuth(creds, await storedSecretHash(form), raw)
    if (!auth.ok) {
      refuse(form, 'bad_secret', ip)
      return unauthorized()
    }
    if (form.state !== 'open') {
      refuse(form, 'paused', ip)
      return unauthorized()
    }

    const decoded = decodeEmbedBody(raw, request.headers.get('content-type'))
    if (!decoded) {
      refuse(form, 'invalid_body', ip)
      return reply({ ok: false, error: 'Send JSON (application/json) or form fields (application/x-www-form-urlencoded).' }, 400)
    }
    const { input, submittedAt } = parseWebhookBody(decoded, { signature: creds.mode === 'signature' ? creds.signature : undefined })
    if (!input.fields.length) {
      refuse(form, 'invalid_body', ip)
      return reply({ ok: false, error: 'No fields: send at least one field, e.g. { "fields": { "name": "…", "phone": "…" } }.' }, 400)
    }

    const result = await acceptSubmission(serviceDb(), form, input, {
      ip,
      userAgent: request.headers.get('user-agent'),
      origin: 'webhook',
      skipSpam: true,
      submittedAt,
      maxFields: WEBHOOK_MAX_FIELDS,
    })
    if (result.status === 'paused') {
      refuse(form, 'paused', ip)
      return unauthorized()
    }
    if (result.status === 'quota') return reply({ ok: false, error: 'quota_exceeded' }, 429)
    return reply({ ok: true, response_id: result.stored.id, reference: result.stored.reference }, 200)
  } catch (err) {
    console.error(`[webhook] website form ${publicId} failed:`, logText(err))
    return reply({ ok: false, error: 'unexpected' }, 500)
  }
}
