/**
 * Website forms posted by the business's own server (Node, PHP, Firebase,
 * Zapier / Make / n8n …) to POST /api/hooks/website/<public_id>, with the
 * form's secret instead of a browser Origin. Pure, no I/O.
 *
 *   - the secret  `whsec_` + 32 random bytes (base64url). Only its SHA-256
 *                 hash is stored; the plaintext is shown once.
 *   - auth        `Authorization: Bearer whsec_…` (or `X-Webhook-Secret`),
 *                 compared in constant time; or a signature:
 *                 `X-Signature: sha256=<hex>` = HMAC-SHA256 over
 *                 `<X-Timestamp>.<raw body>`, keyed with the secret's
 *                 SHA-256 hex (so the CRM needs only the hash), at most
 *                 5 minutes old.
 *   - the body    JSON or form-encoded; `{ fields, external_id, source,
 *                 submitted_at }` or a flat object. Nested objects and
 *                 arrays become dot keys (quote.total, items.0.name), PHP
 *                 style keys too (quote[total]), so a calculator's whole
 *                 result is kept.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { UTM_KEYS } from './embed'
import { LIMITS } from './schema'
import { parseEmbedBody, SUBMISSION_ID, type EmbedInput } from './website-embed'

export const WEBHOOK_SECRET_PREFIX = 'whsec_'
/** Largest body the webhook reads. */
export const WEBHOOK_MAX_BYTES = 256 * 1024
/** Fields kept per webhook submission (a response's fields stay within one form's limit). */
export const WEBHOOK_MAX_FIELDS = LIMITS.fieldsPerForm - 5
/** How old a signed request may be. */
export const SIGNATURE_MAX_AGE_MS = 5 * 60_000
/** How deep nested objects are flattened. */
const MAX_DEPTH = 6

const SECRET = /^whsec_[A-Za-z0-9_-]{43}$/
const HEX64 = /^[0-9a-f]{64}$/

// ── Secret ──────────────────────────────────────────────────────────────

export function hashWebhookSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex')
}

/** A new secret and its hash. Show `secret` once; store only `hash`. */
export function generateWebhookSecret(): { secret: string; hash: string } {
  const secret = `${WEBHOOK_SECRET_PREFIX}${randomBytes(32).toString('base64url')}`
  return { secret, hash: hashWebhookSecret(secret) }
}

function sameHex(a: string, b: string): boolean {
  if (!HEX64.test(a) || !HEX64.test(b)) return false
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'))
}

/** Does `secret` match the stored hash? Constant time. */
export function secretMatches(secret: string, storedHash: string): boolean {
  if (!SECRET.test(secret)) return false
  return sameHex(hashWebhookSecret(secret), storedHash)
}

// ── Credentials ─────────────────────────────────────────────────────────

export type WebhookCredentials =
  | { mode: 'secret'; secret: string }
  | { mode: 'signature'; signature: string; timestamp: string }

/** What the request carries to prove it is the form's server; null when nothing usable. */
export function readCredentials(headers: Headers): WebhookCredentials | null {
  const auth = headers.get('authorization')?.trim() ?? ''
  const bearer = /^bearer\s+(\S+)$/i.exec(auth)?.[1]
  const secret = bearer ?? headers.get('x-webhook-secret')?.trim()
  if (secret) return { mode: 'secret', secret }
  const sig = /^sha256=([0-9a-f]{64})$/i.exec(headers.get('x-signature')?.trim() ?? '')?.[1]
  const timestamp = headers.get('x-timestamp')?.trim()
  if (sig && timestamp) return { mode: 'signature', signature: sig.toLowerCase(), timestamp }
  return null
}

/** X-Timestamp in seconds (or milliseconds) since the epoch, as ms; null when unreadable. */
export function timestampMs(timestamp: string): number | null {
  if (!/^\d{9,13}$/.test(timestamp)) return null
  const n = Number(timestamp)
  return n < 1e12 ? n * 1000 : n
}

/**
 * The signature for a request: HMAC-SHA256 over `<timestamp>.<body>`,
 * keyed with the secret's SHA-256 hex. What a sender computes, too.
 */
export function signWebhook(secretHash: string, timestamp: string, rawBody: string): string {
  return createHmac('sha256', secretHash).update(`${timestamp}.${rawBody}`).digest('hex')
}

export type AuthFailure = 'missing' | 'bad_secret' | 'stale' | 'bad_signature'

/** Do these credentials prove the form's secret (for this exact body, when signed)? */
export function checkWebhookAuth(
  creds: WebhookCredentials | null,
  storedHash: string | null,
  rawBody: string,
  now: number = Date.now(),
): { ok: true } | { ok: false; why: AuthFailure } {
  if (!creds || !storedHash) return { ok: false, why: 'missing' }
  if (creds.mode === 'secret') return secretMatches(creds.secret, storedHash) ? { ok: true } : { ok: false, why: 'bad_secret' }
  const ts = timestampMs(creds.timestamp)
  if (ts === null || Math.abs(now - ts) > SIGNATURE_MAX_AGE_MS) return { ok: false, why: 'stale' }
  return sameHex(signWebhook(storedHash, creds.timestamp, rawBody), creds.signature) ? { ok: true } : { ok: false, why: 'bad_signature' }
}

// ── Body ────────────────────────────────────────────────────────────────

/** Envelope keys of a webhook body (everything else in a flat body is a field). */
const ENVELOPE = new Set(['fields', 'external_id', 'submission_id', 'source', 'submitted_at', 'page_url', 'utm'])

/** `quote[total]` (PHP / form posts) → `quote.total`. */
function dotKey(key: string): string {
  return key.replace(/\[([^\]]*)\]/g, (_, k: string) => (k ? `.${k}` : '')).replace(/^\.+/, '')
}

const isPrimitive = (v: unknown) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'

/**
 * Nested objects and arrays as dot keys, so nothing is lost: { quote:
 * { total: 5 } } → quote.total; a list of plain values stays one field
 * (shown comma separated); a list of objects → items.0.name …
 */
export function flattenFields(source: Record<string, unknown>, max = WEBHOOK_MAX_FIELDS): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  let count = 0
  const walk = (value: unknown, path: string, depth: number) => {
    if (count >= max || value === null || value === undefined) return
    if (isPrimitive(value)) {
      out[path] = value
      count++
      return
    }
    if (Array.isArray(value)) {
      if (value.every(isPrimitive)) {
        out[path] = value
        count++
        return
      }
      if (depth >= MAX_DEPTH) return
      value.forEach((v, i) => walk(v, `${path}.${i}`, depth + 1))
      return
    }
    if (typeof value === 'object' && depth < MAX_DEPTH) {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) walk(v, path ? `${path}.${dotKey(k)}` : dotKey(k), depth + 1)
    }
  }
  for (const [k, v] of Object.entries(source)) walk(v, dotKey(k), 0)
  return out
}

/** Any id the sender uses (an order number, a Zapier id …) as a stable submission id. */
export function externalSubmissionId(raw: unknown): string | null {
  const s = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : typeof raw === 'string' ? raw.trim() : ''
  if (!s || s.length > 500) return null
  if (SUBMISSION_ID.test(s)) return s
  return `x_${createHash('sha256').update(s).digest('hex').slice(0, 40)}`
}

/** When it happened, if the sender says so and it is believable (the last 7 days, not the future). */
function submittedAt(raw: unknown, now: number): Date | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null
  const t = typeof raw === 'number' ? (raw < 1e12 ? raw * 1000 : raw) : Date.parse(raw)
  if (!Number.isFinite(t) || t > now + 5 * 60_000 || t < now - 7 * 86_400_000) return null
  return new Date(t)
}

export interface WebhookSubmission {
  input: EmbedInput
  submittedAt: Date | null
}

/**
 * A webhook body (already decoded) as a submission. `fields` when the
 * sender wraps them, else every non-envelope key. Values are cleaned like
 * the script's (HTML stripped, lengths capped, secrets and card fields
 * dropped). A signed request without its own id uses the signature as
 * the id, so a replay is stored once.
 */
export function parseWebhookBody(raw: Record<string, unknown>, opts: { signature?: string; now?: number } = {}): WebhookSubmission {
  const now = opts.now ?? Date.now()
  const wrapped = raw.fields && typeof raw.fields === 'object' && !Array.isArray(raw.fields) ? (raw.fields as Record<string, unknown>) : null
  const source = wrapped ?? Object.fromEntries(Object.entries(raw).filter(([k]) => !ENVELOPE.has(k) && !k.startsWith('utm_')))
  const fields = flattenFields(source)

  const utm: Record<string, unknown> = raw.utm && typeof raw.utm === 'object' && !Array.isArray(raw.utm) ? { ...(raw.utm as object) } : {}
  for (const k of UTM_KEYS) if (utm[k] === undefined && typeof raw[k] === 'string') utm[k] = raw[k]
  if (utm.utm_source === undefined && typeof raw.source === 'string') utm.utm_source = raw.source

  const id = externalSubmissionId(raw.external_id ?? raw.submission_id) ?? (opts.signature ? `sig_${opts.signature.slice(0, 40)}` : null)
  const input = parseEmbedBody(
    { submission_id: id ?? undefined, fields, utm, page_url: typeof raw.page_url === 'string' ? raw.page_url : undefined },
    now,
    { maxFields: WEBHOOK_MAX_FIELDS },
  )
  return { input, submittedAt: submittedAt(raw.submitted_at, now) }
}

// Sample code lives in a module the browser can load (this one uses node:crypto).
export { SECRET_PLACEHOLDER, WEBHOOK_SAMPLES, webhookSample, webhookUrl, type WebhookSample } from './webhook-samples'
