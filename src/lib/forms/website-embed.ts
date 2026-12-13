/**
 * Website embed forms: a business keeps its own form (or calculator) on
 * its own site, and /embed.js posts each submission to
 * POST /api/embed/<public_id>/submit. Pure, no I/O.
 *
 *   - origins     which sites may post (exact scheme://host[:port])
 *   - the body    JSON, text/plain JSON (fetch keepalive / sendBeacon)
 *                 or form-encoded; every value is untrusted: HTML is
 *                 stripped, lengths are capped, unknown shapes dropped
 *   - the fields  name / email / phone (and company / city) are found
 *                 by their usual names; every other field is kept under
 *                 its original key ("Other details")
 *
 * Each response gets its own schema snapshot built from the keys it
 * carried, so the response page, the lead's answers, webhooks and
 * automations show the site's fields without a builder schema.
 */

import { z } from 'zod'
import { UTM_KEYS, type UtmKey } from './embed'
import { HONEYPOT_FIELD } from './submission'
import {
  formSchemaSchema,
  isHttpUrl,
  LIMITS,
  ORIGIN,
  type ContactTarget,
  type FormField,
  type FormSchema,
} from './schema'

/** Largest body the embed endpoint reads (fetch keepalive caps at 64 KB anyway). */
export const EMBED_MAX_BYTES = 64 * 1024
/** Fields kept per submission; the rest are dropped. */
export const EMBED_MAX_FIELDS = 60
/** A field's key, as the site named it. */
export const EMBED_MAX_KEY = 100
/** A field's value. */
export const EMBED_MAX_VALUE = LIMITS.paragraph

export const SUBMISSION_ID = /^[A-Za-z0-9_-]{8,64}$/

// ── Origins ─────────────────────────────────────────────────────────────

/**
 * What a person typed as a website ("example.com", "https://www.example.com/contact")
 * as an origin: scheme://host[:port], lower case. https unless given.
 * Null when it isn't a website.
 */
export function normalizeOrigin(input: string): string | null {
  const raw = input.trim()
  if (!raw || raw.length > 300) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username || url.password) return null
  const origin = `${url.protocol}//${url.host}`.toLowerCase()
  return ORIGIN.test(origin) ? origin : null
}

/**
 * Is the request's Origin header one of the form's sites? Exact scheme,
 * host and port: no wildcards, no subdomains, localhost only when listed.
 */
export function isAllowedOrigin(origin: string | null, allowed: readonly string[]): origin is string {
  if (!origin || origin === 'null') return false
  const o = origin.trim().toLowerCase()
  return ORIGIN.test(o) && allowed.includes(o)
}

/** CORS headers for an allowed origin: echoed back, never "*". */
export function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
}

// ── Body ────────────────────────────────────────────────────────────────

export interface EmbedInput {
  /** The script's id for this submission: a repeat is stored once. */
  submissionId: string | null
  /** [original key, cleaned value], in the order they came, empties dropped. */
  fields: [string, string][]
  pageUrl: string | null
  referrer: string | null
  utm: Partial<Record<UtmKey, string>>
  honeypot: string
  /** ms from the script loading to the submit. */
  elapsedMs: number | null
  captcha: string
}

/** Keys that are never stored: secrets, CSRF tokens, captcha answers, card data. */
const SENSITIVE_KEY =
  /pass(word)?|passwd|pwd|csrf|xsrf|(^|_)token$|authenticity|nonce|recaptcha|turnstile|captcha|card.?(number|no)|cvv|cvc|iban|^_wp|^__/i

/** Body keys that are not fields. */
const RESERVED = new Set([
  'submission_id',
  'fields',
  'page_url',
  'referrer',
  'utm',
  HONEYPOT_FIELD,
  'ts',
  'elapsed_ms',
  'captcha',
  'cf-turnstile-response',
  ...UTM_KEYS,
])

/** Text with tags and control characters removed, trimmed and capped. */
export function cleanText(v: string, max: number): string {
  return v
    .replace(/<\/?[a-z!][^>]*>/gi, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max)
}

function valueText(v: unknown): string {
  if (typeof v === 'string') return cleanText(v, EMBED_MAX_VALUE)
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  if (typeof v === 'boolean') return v ? 'yes' : ''
  if (Array.isArray(v)) {
    return cleanText(
      v
        .filter((x) => typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x)))
        .map(String)
        .join(', '),
      EMBED_MAX_VALUE,
    )
  }
  return ''
}

const optionalString = (max: number) => z.string().max(max).optional().catch(undefined)
const optionalNumber = z.number().finite().optional().catch(undefined)

const bodySchema = z
  .object({
    submission_id: z.string().regex(SUBMISSION_ID).optional().catch(undefined),
    fields: z.record(z.string(), z.unknown()).optional().catch(undefined),
    page_url: optionalString(2000),
    referrer: optionalString(2000),
    utm: z.record(z.string(), z.unknown()).optional().catch(undefined),
    [HONEYPOT_FIELD]: z.unknown().optional(),
    ts: optionalNumber,
    elapsed_ms: optionalNumber,
    captcha: optionalString(4096),
    'cf-turnstile-response': optionalString(4096),
  })
  .passthrough()

function cleanUrl(v: string | undefined): string | null {
  const s = v ? cleanText(v, 2000) : ''
  return s && isHttpUrl(s) ? s : null
}

/** Body text → an object, by content type. Null when it is neither JSON nor a form. */
export function decodeEmbedBody(text: string, contentType: string | null): Record<string, unknown> | null {
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase()
  if (type === 'application/x-www-form-urlencoded') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of new URLSearchParams(text)) {
      if (k in out) {
        const prev = out[k]
        out[k] = Array.isArray(prev) ? [...prev, v] : [prev, v]
      } else out[k] = v
    }
    if (typeof out.ts === 'string') out.ts = Number(out.ts)
    if (typeof out.elapsed_ms === 'string') out.elapsed_ms = Number(out.elapsed_ms)
    return out
  }
  // application/json, and text/plain (what fetch keepalive / sendBeacon send without a preflight).
  if (type === 'application/json' || type === 'text/plain' || type === '') {
    try {
      const v: unknown = JSON.parse(text)
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
    } catch {
      return null
    }
  }
  return null
}

/**
 * The submission, leniently: malformed parts become empty, never an
 * error. Fields come from `fields`, or (a plain form post) from every
 * key that isn't one of the envelope's own.
 */
export function parseEmbedBody(raw: Record<string, unknown>, now: number = Date.now()): EmbedInput {
  const b = bodySchema.parse(raw)
  const source: Record<string, unknown> =
    b.fields ?? Object.fromEntries(Object.entries(raw).filter(([k]) => !RESERVED.has(k) && !k.startsWith('utm_')))

  const fields: [string, string][] = []
  const seen = new Set<string>()
  for (const [rawKey, rawValue] of Object.entries(source)) {
    if (fields.length >= EMBED_MAX_FIELDS) break
    const key = cleanText(rawKey, EMBED_MAX_KEY)
    if (!key || seen.has(key) || SENSITIVE_KEY.test(key)) continue
    const value = valueText(rawValue)
    if (!value) continue
    seen.add(key)
    fields.push([key, value])
  }

  const utmIn: Record<string, unknown> = { ...(b.utm ?? {}) }
  for (const k of UTM_KEYS) if (utmIn[k] === undefined && typeof raw[k] === 'string') utmIn[k] = raw[k]
  const pageUrl = cleanUrl(b.page_url)
  if (pageUrl) {
    // Fill what the script didn't send from the page's own query string.
    const params = new URL(pageUrl).searchParams
    for (const k of UTM_KEYS) if (utmIn[k] === undefined && params.get(k)) utmIn[k] = params.get(k)
  }
  const utm: Partial<Record<UtmKey, string>> = {}
  for (const k of UTM_KEYS) {
    const v = typeof utmIn[k] === 'string' ? cleanText(utmIn[k] as string, 200) : ''
    if (v) utm[k] = v
  }

  let elapsedMs: number | null = null
  if (b.elapsed_ms !== undefined && b.elapsed_ms >= 0) elapsedMs = b.elapsed_ms
  else if (b.ts !== undefined && now - b.ts >= 0 && now - b.ts < 7 * 86_400_000) elapsedMs = now - b.ts

  // The honeypot is the envelope's own `website`; a site's real "website" question inside `fields` is just a field.
  const honey = raw[HONEYPOT_FIELD]
  return {
    submissionId: b.submission_id ?? null,
    fields,
    pageUrl,
    referrer: cleanUrl(b.referrer),
    utm,
    honeypot: typeof honey === 'string' ? honey : '',
    elapsedMs,
    captcha: (b.captcha ?? b['cf-turnstile-response'] ?? '').trim(),
  }
}

// ── Fields → schema snapshot + answers ──────────────────────────────────

/** Usual names of contact fields, compared lower case with spaces and dashes as "_". */
const CONTACT_KEYS: [ContactTarget, string[]][] = [
  ['name', ['name', 'full_name', 'fullname', 'your_name', 'contact_name', 'customer_name']],
  ['first_name', ['first_name', 'firstname', 'fname', 'given_name']],
  ['last_name', ['last_name', 'lastname', 'lname', 'surname', 'family_name']],
  ['email', ['email', 'mail', 'e_mail', 'email_address', 'your_email']],
  [
    'phone',
    ['phone', 'mobile', 'tel', 'telephone', 'whatsapp', 'contact_number', 'phone_number', 'mobile_number', 'your_phone', 'whatsapp_number'],
  ],
  ['company', ['company', 'company_name', 'organisation', 'organization', 'business_name']],
  ['city', ['city', 'town', 'location']],
]

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{2,63}$/

export function normalizedKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s-]+/g, '_')
}

/** The contact target a site's field name means, if any. */
export function contactTargetFor(key: string): ContactTarget | null {
  const k = normalizedKey(key)
  for (const [target, names] of CONTACT_KEYS) if (names.includes(k)) return target
  return null
}

export const EMBED_CONTACT_SECTION = '__contact'
export const EMBED_OTHER_SECTION = '__other'

/** A stable field id for a site's key: allowed characters only, unique within the response. */
function fieldIdFor(key: string, used: Set<string>): string {
  const base = key.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'field'
  let id = base
  for (let n = 2; used.has(id); n++) id = `${base.slice(0, 60)}_${n}`
  used.add(id)
  return id
}

export interface EmbedAnswers {
  schema: FormSchema
  answers: Record<string, string>
}

/**
 * The response's schema snapshot and answers. Contact fields first (with
 * maps_to, so the contact, lead and deal pick them up), then every other
 * field as "Other details", labelled with the site's own key.
 */
export function embedAnswers(fields: [string, string][], otherTitle = 'Other details'): EmbedAnswers {
  const used = new Set<string>([EMBED_CONTACT_SECTION, EMBED_OTHER_SECTION])
  const mapped = new Set<ContactTarget>()
  const contact: FormField[] = []
  const other: FormField[] = []
  const answers: Record<string, string> = {}
  for (const [key, value] of fields) {
    const id = fieldIdFor(key, used)
    const label = key.slice(0, LIMITS.label)
    answers[id] = value
    let target = contactTargetFor(key)
    if (target && mapped.has(target)) target = null
    if (target === 'email' && !EMAIL.test(value)) target = null
    if (target) {
      mapped.add(target)
      const type = target === 'email' ? 'email' : target === 'phone' ? 'phone' : 'short_text'
      contact.push({ id, type, label, maps_to: target })
      if (target === 'email') answers[id] = value.toLowerCase()
    } else {
      other.push({ id, type: value.length > LIMITS.shortText ? 'paragraph' : 'short_text', label })
    }
  }
  const sections: FormSchema['sections'] = [{ id: EMBED_CONTACT_SECTION, title: '', fields: contact }]
  if (other.length) sections.push({ id: EMBED_OTHER_SECTION, title: otherTitle, fields: other })
  return { schema: { sections }, answers }
}

/** What an embed form shows in the dashboard before any submission (and its published_schema). */
export function embedBaseSchema(): FormSchema {
  return {
    sections: [
      {
        id: EMBED_CONTACT_SECTION,
        title: '',
        fields: [
          { id: 'name', type: 'short_text', label: 'name', maps_to: 'name' },
          { id: 'email', type: 'email', label: 'email', maps_to: 'email' },
          { id: 'phone', type: 'phone', label: 'phone', maps_to: 'phone' },
        ],
      },
    ],
  }
}

/** Sanity: a snapshot embedAnswers made is a valid schema (used by tests). */
export function isValidSnapshot(schema: FormSchema): boolean {
  return formSchemaSchema.safeParse(schema).success
}

// ── Snippets ────────────────────────────────────────────────────────────

/** Usage A: capture the site's own form on submit. */
export function autoCaptureSnippet(origin: string, publicId: string, selector = 'form'): string {
  const src = `${origin.replace(/\/+$/, '')}/embed.js`
  return `<script src="${src}" data-form="${publicId}" data-selector="${selector.replace(/"/g, '&quot;')}" async></script>`
}

/** Usage B: send from your own code (a calculator, a multi-step widget …). */
export function manualSnippet(origin: string, publicId: string, example: Record<string, string | number>): string {
  const src = `${origin.replace(/\/+$/, '')}/embed.js`
  const body = JSON.stringify(example, null, 2).replace(/\n/g, '\n  ')
  return [
    `<script src="${src}" async></script>`,
    '<script>',
    '  window.axchat = window.axchat || { q: [], submit: function () { var a = arguments; return new Promise(function (r) { window.axchat.q.push([a, r]) }) } };',
    `  // Call this when the visitor submits; it never throws and resolves { ok: true | false }.`,
    `  window.axchat.submit(${JSON.stringify(publicId)}, ${body});`,
    '</script>',
  ].join('\n')
}

/** The fields the seeded "Turf Calculator" form is shown with (Usage B example). */
export const TURF_CALCULATOR_EXAMPLE = {
  name: 'Ravi Kumar',
  phone: '9876543210',
  area_sqft: 1200,
  turf_type: 'Premium 40mm',
  estimate_total: 96000,
}

/** The fields of the seeded "Contact Us" form's example. */
export const CONTACT_US_EXAMPLE = {
  name: 'Ravi Kumar',
  email: 'ravi@example.com',
  phone: '9876543210',
  message: 'I would like a quote for my terrace.',
}
