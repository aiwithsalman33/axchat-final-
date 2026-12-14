/**
 * Website embed forms: a business keeps its own form (or calculator) on
 * its own site, and /embed.js posts each submission to
 * POST /api/embed/<public_id>/submit. Pure, no I/O.
 *
 *   - origins     which sites may post: exact scheme://host[:port], or
 *                 every subdomain of a host (scheme://*.example.com)
 *   - the body    JSON, text/plain JSON (fetch keepalive / sendBeacon)
 *                 or form-encoded; every value is untrusted: HTML is
 *                 stripped, lengths are capped, unknown shapes dropped
 *   - the fields  each one gets a stable key (its name, made safe). Name,
 *                 first / last name, email, phone, company and city are
 *                 found from the key, the label, autocomplete and input
 *                 type the script reports; the form's own mapping wins.
 *                 Every other field is kept as "Other details".
 *   - merging     a multi-step form may send the same submission id
 *                 again: the fields merge, the latest value per key wins
 *
 * Each response gets its own schema snapshot built from the fields it
 * carried, so the response page, the lead's answers, webhooks and
 * automations show the site's fields without a builder schema.
 */

import { z } from 'zod'
import { UTM_KEYS, type UtmKey } from './embed'
import { HONEYPOT_FIELD } from './submission'
import {
  ALLOWED_ORIGIN,
  CONTACT_TARGETS,
  formSchemaSchema,
  isHttpUrl,
  LIMITS,
  ORIGIN,
  type AnswerValue,
  type ContactTarget,
  type EmbedCaptureMode,
  type EmbedPreset,
  type FormField,
  type FormSchema,
} from './schema'

/** Largest body the embed endpoint reads (fetch keepalive caps at 64 KB anyway). */
export const EMBED_MAX_BYTES = 64 * 1024
/** Fields kept per submission (and per merged response); the rest are dropped. */
export const EMBED_MAX_FIELDS = 60
/** A field's key, as the site named it. */
export const EMBED_MAX_KEY = 100
/** A field's value. */
export const EMBED_MAX_VALUE = LIMITS.paragraph
/** A field's label, as the page shows it. */
export const EMBED_MAX_LABEL = 200

export const SUBMISSION_ID = /^[A-Za-z0-9_-]{8,64}$/

// ── Origins ─────────────────────────────────────────────────────────────

/**
 * What a person typed as a website ("example.com",
 * "https://www.example.com/contact", "*.example.com") as an allowed
 * origin: scheme://host[:port] or scheme://*.host[:port], lower case.
 * https unless given. Null when it isn't a website.
 */
export function normalizeOrigin(input: string): string | null {
  let raw = input.trim()
  if (!raw || raw.length > 300) return null
  let scheme = 'https://'
  const m = /^([a-z][a-z0-9+.-]*):\/\//i.exec(raw)
  if (m) {
    scheme = `${m[1].toLowerCase()}://`
    raw = raw.slice(m[0].length)
  }
  let wildcard = false
  if (raw.startsWith('*.')) {
    wildcard = true
    raw = raw.slice(2)
  }
  let url: URL
  try {
    url = new URL(`${scheme}${raw}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (url.username || url.password) return null
  // "*.localhost" or a wildcard on a bare suffix ("*.com") is too broad to mean anything.
  if (wildcard && (url.hostname === 'localhost' || !url.hostname.includes('.'))) return null
  const origin = `${url.protocol}//${wildcard ? '*.' : ''}${url.host}`.toLowerCase()
  return ALLOWED_ORIGIN.test(origin) ? origin : null
}

/**
 * Is the request's Origin header one of the form's sites? Exact scheme,
 * host and port, or a subdomain of a "*." entry (same scheme and port;
 * the bare domain needs its own entry). localhost only when listed.
 */
export function isAllowedOrigin(origin: string | null, allowed: readonly string[]): origin is string {
  if (!origin || origin === 'null') return false
  const o = origin.trim().toLowerCase()
  if (!ORIGIN.test(o)) return false
  if (allowed.includes(o)) return true
  const m = /^(https?:\/\/)([^:/]+)(:\d+)?$/.exec(o)
  if (!m) return false
  const [, scheme, host, port = ''] = m
  return allowed.some((a) => {
    const w = /^(https?:\/\/)\*\.([^:/]+)(:\d+)?$/.exec(a)
    return Boolean(w && w[1] === scheme && (w[3] ?? '') === port && host.endsWith(`.${w[2]}`))
  })
}

/**
 * The other spelling of a site people forget: https://example.com ↔
 * https://www.example.com, and the bare domain of a "*." entry (which
 * "*." does not include). Only those not on the list yet.
 */
export function originSuggestions(allowed: readonly string[]): string[] {
  const out: string[] = []
  const add = (o: string) => {
    if (!allowed.includes(o) && !out.includes(o)) out.push(o)
  }
  for (const a of allowed) {
    const m = /^(https?:\/\/)(\*\.)?([^:/]+)(:\d+)?$/.exec(a)
    if (!m) continue
    const [, scheme, wildcard, host, port = ''] = m
    if (host === 'localhost' || /^[\d.]+$/.test(host) || host.startsWith('[')) continue
    if (wildcard) {
      // "*.example.com" covers www.example.com but not example.com itself.
      if (!isAllowedOrigin(`${scheme}${host}${port}`, allowed)) add(`${scheme}${host}${port}`)
      continue
    }
    const other = host.startsWith('www.') ? host.slice(4) : `www.${host}`
    if (other.includes('.') && !isAllowedOrigin(`${scheme}${other}${port}`, allowed)) add(`${scheme}${other}${port}`)
  }
  return out
}

/** Why a page's address is or isn't accepted, for the "Test from this domain" checker. */
export type OriginCheck =
  | { ok: true; origin: string; matched: string }
  | { ok: false; origin: null; why: 'invalid' }
  | { ok: false; origin: string; why: 'other_www' | 'wildcard_bare' | 'scheme' | 'port' | 'not_listed'; fix: string }

/**
 * What the browser sends as Origin from a page at `url` (scheme://host[:port],
 * never the path), and whether the form accepts it; when not, the likely
 * slip (www vs bare domain, http vs https, a port, "*." without the bare
 * domain) and the exact entry to add.
 */
export function checkPageOrigin(url: string, allowed: readonly string[]): OriginCheck {
  const origin = normalizeOrigin(url)
  if (!origin || origin.includes('*')) return { ok: false, origin: null, why: 'invalid' }
  if (isAllowedOrigin(origin, allowed)) {
    const matched = allowed.includes(origin) ? origin : (allowed.find((a) => a.includes('*') && isAllowedOrigin(origin, [a])) ?? origin)
    return { ok: true, origin, matched }
  }
  const m = /^(https?:\/\/)([^:/]+)(:\d+)?$/.exec(origin)!
  const [, scheme, host, port = ''] = m
  const hosts = allowed.map((a) => /^(https?:\/\/)(\*\.)?([^:/]+)(:\d+)?$/.exec(a)).filter((x): x is RegExpExecArray => Boolean(x))
  const bare = (h: string) => h.replace(/^www\./, '')
  let why: 'other_www' | 'wildcard_bare' | 'scheme' | 'port' | 'not_listed' = 'not_listed'
  if (hosts.some((h) => h[2] && h[3] === host)) why = 'wildcard_bare'
  else if (hosts.some((h) => !h[2] && h[3] !== host && bare(h[3]) === bare(host) && h[1] === scheme)) why = 'other_www'
  else if (hosts.some((h) => h[3] === host && h[1] !== scheme)) why = 'scheme'
  else if (hosts.some((h) => h[3] === host && h[1] === scheme && (h[4] ?? '') !== port)) why = 'port'
  return { ok: false, origin, why, fix: origin }
}

/** A website form's status chip. */
export type WebsiteFormState = 'paused' | 'blocked' | 'receiving' | 'not_detected' | 'waiting'

/**
 * Paused; the newest request was refused (newer than the newest
 * response); receiving; or nothing yet: the script was never seen on the
 * site ("not detected") or is installed / the server is set up and no
 * submission has come ("waiting").
 */
export function websiteFormState(f: {
  status: string
  connection?: 'script' | 'webhook'
  lastSeenAt?: string | null
  lastResponseAt?: string | null
  lastRejectedAt?: string | null
}): WebsiteFormState {
  if (f.status === 'closed') return 'paused'
  const response = f.lastResponseAt ? Date.parse(f.lastResponseAt) : null
  const rejected = f.lastRejectedAt ? Date.parse(f.lastRejectedAt) : null
  if (rejected !== null && (response === null || rejected > response)) return 'blocked'
  if (response !== null) return 'receiving'
  if ((f.connection ?? 'script') === 'script' && !f.lastSeenAt) return 'not_detected'
  return 'waiting'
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

/** What the script saw about a field on the page (never its value). */
export interface FieldHint {
  label?: string
  type?: string
  autocomplete?: string
}

export interface EmbedInput {
  /** The script's id for this submission: a repeat merges into the first. */
  submissionId: string | null
  /** [original key, cleaned value], in the order they came, empties dropped. */
  fields: [string, string][]
  /** By original key. */
  hints: Record<string, FieldHint>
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
  /pass(word)?|passwd|pwd|csrf|xsrf|(^|_)token$|authenticity|nonce|recaptcha|turnstile|captcha|card.?(number|no)|cc.?(num|number|exp|csc)|cvv|cvc|iban|^_wp|^__/i
/** Autocomplete values of payment and secret fields. */
const SENSITIVE_AUTOCOMPLETE = /^(cc-|current-password|new-password|one-time-code)/i

/** Body keys that are not fields. */
const RESERVED = new Set([
  'submission_id',
  'fields',
  'meta',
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
    meta: z.record(z.string(), z.unknown()).optional().catch(undefined),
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

function cleanHint(raw: unknown): FieldHint | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const pick = (k: string, max: number) => (typeof r[k] === 'string' ? cleanText(r[k] as string, max) : '')
  const hint: FieldHint = {}
  const label = pick('label', EMBED_MAX_LABEL)
  const type = pick('type', 30).toLowerCase()
  const autocomplete = pick('autocomplete', 60).toLowerCase()
  if (label) hint.label = label
  if (type) hint.type = type
  if (autocomplete) hint.autocomplete = autocomplete
  return Object.keys(hint).length ? hint : null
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
export function parseEmbedBody(
  raw: Record<string, unknown>,
  now: number = Date.now(),
  opts: { maxFields?: number } = {},
): EmbedInput {
  const maxFields = opts.maxFields ?? EMBED_MAX_FIELDS
  const b = bodySchema.parse(raw)
  const source: Record<string, unknown> =
    b.fields ?? Object.fromEntries(Object.entries(raw).filter(([k]) => !RESERVED.has(k) && !k.startsWith('utm_')))
  const metaIn = b.meta ?? {}

  const fields: [string, string][] = []
  const hints: Record<string, FieldHint> = {}
  const seen = new Set<string>()
  for (const [rawKey, rawValue] of Object.entries(source)) {
    if (fields.length >= maxFields) break
    const key = cleanText(rawKey, EMBED_MAX_KEY)
    if (!key || seen.has(key) || SENSITIVE_KEY.test(key)) continue
    const hint = cleanHint(metaIn[rawKey])
    if (hint?.type === 'password' || hint?.type === 'file' || (hint?.autocomplete && SENSITIVE_AUTOCOMPLETE.test(hint.autocomplete))) {
      continue
    }
    const value = valueText(rawValue)
    if (!value) continue
    seen.add(key)
    fields.push([key, value])
    if (hint) hints[key] = hint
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
    hints,
    pageUrl,
    referrer: cleanUrl(b.referrer),
    utm,
    honeypot: typeof honey === 'string' ? honey : '',
    elapsedMs,
    captcha: (b.captcha ?? b['cf-turnstile-response'] ?? '').trim(),
  }
}

// ── Detection ───────────────────────────────────────────────────────────

/** Usual names of contact fields, compared lower case with spaces and dashes as "_". */
const CONTACT_KEYS: [ContactTarget, string[]][] = [
  ['name', ['name', 'full_name', 'fullname', 'your_name', 'contact_name', 'customer_name', 'client_name']],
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

/** Words of a key or label: "yourPhone-Number" → ["your", "phone", "number"]. */
function words(s: string): string[] {
  return s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** Filler words around a person's name ("Your full name *"). */
const NAME_FILLER = new Set(['your', 'full', 'name', 'contact', 'customer', 'client', 'the', 'person', 'enter', 'please'])

function byWords(ws: string[]): ContactTarget | null {
  const has = (...xs: string[]) => xs.some((x) => ws.includes(x))
  if (has('email', 'mail', 'emailaddress') || ws.join('_').includes('e_mail')) return 'email'
  if (has('phone', 'mobile', 'tel', 'telephone', 'whatsapp', 'cell', 'cellphone', 'phonenumber', 'mobileno')) return 'phone'
  if ((has('first') && has('name')) || has('fname', 'firstname', 'forename')) return 'first_name'
  if ((has('last', 'family') && has('name')) || has('lname', 'lastname', 'surname')) return 'last_name'
  if (has('company', 'organisation', 'organization', 'business', 'firm')) return 'company'
  if (has('city', 'town')) return 'city'
  if (has('name', 'fullname') && ws.every((w) => NAME_FILLER.has(w) || w === 'fullname')) return 'name'
  return null
}

const AUTOCOMPLETE: Record<string, ContactTarget> = {
  name: 'name',
  'given-name': 'first_name',
  'family-name': 'last_name',
  email: 'email',
  tel: 'phone',
  'tel-national': 'phone',
  organization: 'company',
  'address-level2': 'city',
}

/**
 * The contact target a site's field means, if any: the input's
 * autocomplete, then its type (email, tel), then its key (usual names,
 * then words), then its label's words.
 */
export function contactTargetFor(key: string, hint?: FieldHint): ContactTarget | null {
  const ac = hint?.autocomplete?.split(/\s+/).pop()
  if (ac && AUTOCOMPLETE[ac]) return AUTOCOMPLETE[ac]
  if (hint?.type === 'email') return 'email'
  if (hint?.type === 'tel') return 'phone'
  const k = normalizedKey(key)
  for (const [target, names] of CONTACT_KEYS) if (names.includes(k)) return target
  return byWords(words(key)) ?? (hint?.label ? byWords(words(hint.label)) : null)
}

/** Words that make a field a yes/no consent box. */
const CONSENT_WORDS = new Set(['consent', 'agree', 'agreed', 'optin', 'gdpr', 'accept'])
const TRUTHY = /^(yes|true|on|1|checked|agree|agreed|y)$/i

function looksLikeConsent(key: string, hint?: FieldHint): boolean {
  return [...words(key), ...words(hint?.label ?? '')].some((w) => CONSENT_WORDS.has(w))
}

// ── Fields → schema snapshot + answers ──────────────────────────────────

export const EMBED_CONTACT_SECTION = '__contact'
export const EMBED_OTHER_SECTION = '__other'
/** Fields mapped to "Notes": added to the contact's notes by the ingest. */
export const EMBED_NOTES_SECTION = '__notes'

const SECTION_IDS = new Set([EMBED_CONTACT_SECTION, EMBED_OTHER_SECTION, EMBED_NOTES_SECTION])

/** A field's stable key: allowed characters only (what mappings and "Deal value from" use). */
export function embedFieldKey(key: string): string {
  return key.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'field'
}

function uniqueKey(base: string, used: Set<string>): string {
  let id = base
  for (let n = 2; used.has(id); n++) id = `${base.slice(0, 56)}_${n}`
  used.add(id)
  return id
}

/** One field of a submission, by its stable key. */
export interface EmbedEntry {
  key: string
  label: string
  value: string
  hint?: FieldHint
}

/** The submission's fields as entries with stable, unique keys. */
export function embedEntries(input: Pick<EmbedInput, 'fields' | 'hints'>): EmbedEntry[] {
  const used = new Set<string>(SECTION_IDS)
  return input.fields.map(([key, value]) => {
    const hint = input.hints[key]
    return { key: uniqueKey(embedFieldKey(key), used), label: (hint?.label || key).slice(0, LIMITS.label), value, hint }
  })
}

/**
 * Merge a later call of the same submission into the stored one: the
 * latest value per key wins, new keys are added at the end, keys the
 * later call left out are kept. At most `max` fields.
 */
export function mergeEntries(previous: EmbedEntry[], next: EmbedEntry[], max = EMBED_MAX_FIELDS): EmbedEntry[] {
  const out = previous.map((e) => ({ ...e }))
  for (const e of next) {
    const i = out.findIndex((p) => p.key === e.key)
    if (i >= 0) out[i] = { ...out[i], value: e.value, label: e.hint?.label ? e.label : out[i].label, hint: e.hint ?? out[i].hint }
    else if (out.length < max) out.push(e)
  }
  return out
}

/** A stored response's fields back as entries (for merging). */
export function entriesFromSnapshot(schema: FormSchema, answers: Record<string, AnswerValue>): EmbedEntry[] {
  const out: EmbedEntry[] = []
  for (const s of schema.sections) {
    for (const f of s.fields) {
      const v = answers[f.id]
      const value =
        typeof v === 'string' ? v : typeof v === 'number' ? String(v) : v === true ? 'yes' : Array.isArray(v) ? v.join(', ') : ''
      // A consent box's label is the workspace's wording, not the site's: keep the key.
      if (value) out.push({ key: f.id, label: f.type === 'consent' ? f.id : f.label, value })
    }
  }
  return out
}

export interface EmbedAnswers {
  schema: FormSchema
  answers: Record<string, AnswerValue>
}

export interface EmbedAnswerOptions {
  /** "Other details" section title. */
  otherTitle?: string
  /** "Notes" section title. */
  notesTitle?: string
  /** The form's mapping: field key → target (settings.embed_mapping). */
  mapping?: Record<string, string>
  /** The consent wording the site shows (settings.consent_text). */
  consentText?: string
}

const isContactTarget = (v: string): v is ContactTarget => (CONTACT_TARGETS as readonly string[]).includes(v)

/**
 * The response's schema snapshot and answers. Contact fields first (with
 * maps_to, so the contact, lead and deal pick them up), then every other
 * field as "Other details", labelled as the page labels it. The form's
 * mapping decides first; a field it doesn't list is detected. "ignore"
 * drops the field; "notes" puts it in a Notes section; "consent" makes it
 * the WhatsApp consent box; "field:<id>" fills that contact custom field.
 */
export function embedAnswers(entries: EmbedEntry[], opts: EmbedAnswerOptions = {}): EmbedAnswers {
  const mapping = opts.mapping ?? {}
  const mapped = new Set<ContactTarget>()
  let consentTaken = false
  const contact: FormField[] = []
  const other: FormField[] = []
  const notes: FormField[] = []
  const answers: Record<string, AnswerValue> = {}
  const textType = (v: string): 'paragraph' | 'short_text' => (v.length > LIMITS.shortText ? 'paragraph' : 'short_text')

  for (const e of entries) {
    const set = mapping[e.key]
    if (set === 'ignore') continue
    const id = e.key
    const label = e.label || e.key

    if (set?.startsWith('field:')) {
      other.push({ id, type: textType(e.value), label, maps_to: { custom_field_id: set.slice(6).toLowerCase() } })
      answers[id] = e.value
      continue
    }
    if (set === 'notes') {
      notes.push({ id, type: 'paragraph', label })
      answers[id] = e.value
      continue
    }
    const consent = set === 'consent' || (!set && looksLikeConsent(e.key, e.hint) && TRUTHY.test(e.value))
    if (consent && !consentTaken) {
      consentTaken = true
      contact.push({ id, type: 'consent', label: (opts.consentText?.trim() || label).slice(0, LIMITS.label), whatsapp: true })
      answers[id] = TRUTHY.test(e.value)
      continue
    }

    let target: ContactTarget | null = set ? (isContactTarget(set) ? set : null) : contactTargetFor(e.key, e.hint)
    if (target && mapped.has(target)) target = null
    if (target === 'email' && !EMAIL.test(e.value)) target = null
    if (target) {
      mapped.add(target)
      const type = target === 'email' ? 'email' : target === 'phone' ? 'phone' : 'short_text'
      contact.push({ id, type, label, maps_to: target })
      answers[id] = target === 'email' ? e.value.toLowerCase() : e.value
    } else {
      other.push({ id, type: textType(e.value), label })
      answers[id] = e.value
    }
  }
  const sections: FormSchema['sections'] = [{ id: EMBED_CONTACT_SECTION, title: '', fields: contact }]
  if (other.length) sections.push({ id: EMBED_OTHER_SECTION, title: opts.otherTitle ?? 'Other details', fields: other })
  if (notes.length) sections.push({ id: EMBED_NOTES_SECTION, title: opts.notesTitle ?? 'Notes', fields: notes })
  return { schema: { sections }, answers }
}

/** The fields of an embed response's Notes section, as "Label: value" lines (for the contact's notes). */
export function embedNotes(schema: FormSchema, answers: Record<string, AnswerValue>): string | null {
  const section = schema.sections.find((s) => s.id === EMBED_NOTES_SECTION)
  if (!section) return null
  const lines = section.fields
    .map((f) => (typeof answers[f.id] === 'string' && answers[f.id] ? `${f.label}: ${answers[f.id] as string}` : ''))
    .filter(Boolean)
  return lines.length ? lines.join('\n').slice(0, 5000) : null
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

// ── Mapping table ───────────────────────────────────────────────────────

export interface DetectedField {
  key: string
  label: string
  /** What the latest response did with it: a contact target, 'consent', 'notes', 'field:<id>' or 'other'. */
  detected: string
}

/**
 * The fields recent responses carried (newest first: its label wins),
 * for the form's field mapping table. Distinct keys, first seen first.
 */
export function detectedFields(snapshots: unknown[]): DetectedField[] {
  const out = new Map<string, DetectedField>()
  for (const raw of snapshots) {
    const parsed = formSchemaSchema.safeParse(raw)
    if (!parsed.success) continue
    for (const s of parsed.data.sections) {
      for (const f of s.fields) {
        if (out.has(f.id)) continue
        const detected =
          f.type === 'consent'
            ? 'consent'
            : typeof f.maps_to === 'string'
              ? f.maps_to
              : f.maps_to
                ? `field:${f.maps_to.custom_field_id}`
                : s.id === EMBED_NOTES_SECTION
                  ? 'notes'
                  : 'other'
        out.set(f.id, { key: f.id, label: f.type === 'consent' ? f.id : f.label, detected })
        if (out.size >= EMBED_MAX_FIELDS) return [...out.values()]
      }
    }
  }
  return [...out.values()]
}

// ── Snippets ────────────────────────────────────────────────────────────

/** A selector that may match more than the one form (no id, class or attribute: "form", "div form"). */
export function isBroadSelector(selector: string): boolean {
  const s = selector.trim()
  return !s || !/[#.[]/.test(s)
}

function scriptSrc(origin: string): string {
  return `${origin.replace(/\/+$/, '')}/embed.js`
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;')

/** Usage B: send from your own code (a calculator, a multi-step widget …). */
export function manualSnippet(origin: string, publicId: string, example: Record<string, string | number>): string {
  const body = JSON.stringify(example, null, 2).replace(/\n/g, '\n  ')
  return [
    `<script src="${scriptSrc(origin)}" async></script>`,
    '<script>',
    '  window.axchat = window.axchat || { q: [], submit: function () { var a = arguments; return new Promise(function (r) { window.axchat.q.push([a, r]) }) } };',
    '  // Call this when the visitor submits; it never throws and resolves { ok: true | false }.',
    '  // Multi-step: pass the same { submission_id } as a third argument on every step; the CRM merges them.',
    `  window.axchat.submit(${JSON.stringify(publicId)}, ${body});`,
    '</script>',
  ].join('\n')
}

/** The HTML to paste for a capture mode (with the real public id). */
export function captureSnippet(
  origin: string,
  publicId: string,
  mode: EmbedCaptureMode,
  selector = '',
  example: Record<string, string | number> = PRESET_EXAMPLES.other,
): string {
  const src = scriptSrc(origin)
  if (mode === 'selector') {
    return `<script src="${src}" data-form="${publicId}" data-selector="${attr(selector || 'form')}" async></script>`
  }
  if (mode === 'attribute') {
    return [
      '<!-- 1. Once per page, just before the closing body tag -->',
      `<script src="${src}" async></script>`,
      '',
      '<!-- 2. Add this attribute to the form you want in the CRM -->',
      `<form data-axchat="${publicId}">`,
    ].join('\n')
  }
  return manualSnippet(origin, publicId, example)
}

export const EMBED_PLATFORMS = ['html', 'react', 'nextjs', 'wordpress', 'builder'] as const
export type EmbedPlatform = (typeof EMBED_PLATFORMS)[number]

/**
 * The snippet as each platform takes it. Plain HTML, WordPress and site
 * builders (Webflow, Wix, Shopify custom code) paste the HTML; React /
 * Vite add the script to index.html; Next.js uses next/script.
 */
export function platformSnippet(
  platform: EmbedPlatform,
  origin: string,
  publicId: string,
  mode: EmbedCaptureMode,
  selector = '',
  example: Record<string, string | number> = PRESET_EXAMPLES.other,
): string {
  const src = scriptSrc(origin)
  const call = `window.axchat?.submit('${publicId}', { name, email, phone })`
  if (platform === 'nextjs') {
    const dataAttrs = mode === 'selector' ? ` data-form="${publicId}" data-selector="${attr(selector || 'form')}"` : ''
    return [
      "import Script from 'next/script'",
      '',
      '// app/layout.tsx (or the page with the form):',
      `<Script src="${src}"${dataAttrs} strategy="afterInteractive" />`,
      ...(mode === 'attribute' ? ['', '// On the form:', `<form data-axchat="${publicId}" onSubmit={handleSubmit}>`] : []),
      ...(mode === 'manual' ? ['', '// In your submit handler (window.axchat exists once the script loads):', call] : []),
    ].join('\n')
  }
  if (platform === 'react') {
    return [
      '<!-- index.html, just before the closing body tag -->',
      mode === 'selector' ? captureSnippet(origin, publicId, mode, selector) : `<script src="${src}" async></script>`,
      ...(mode === 'attribute' ? ['', '// On the form component:', `<form data-axchat="${publicId}" onSubmit={handleSubmit}>`] : []),
      ...(mode === 'manual' ? ['', '// In your submit handler:', call] : []),
    ].join('\n')
  }
  return captureSnippet(origin, publicId, mode, selector, example)
}

// ── Presets ─────────────────────────────────────────────────────────────

/** What the manual snippet shows as an example call, per kind of form (placeholders, not data). */
export const PRESET_EXAMPLES: Record<EmbedPreset, Record<string, string | number>> = {
  contact: { name: 'Visitor name', email: 'visitor@example.com', phone: '+1 555 0100', message: 'Their message' },
  quote: { name: 'Visitor name', phone: '+1 555 0100', product: 'Option chosen', quantity: 10, estimate_total: 1200 },
  other: { name: 'Visitor name', email: 'visitor@example.com', phone: '+1 555 0100' },
}

/**
 * What "Send test submission" sends: clearly a test (no phone, so no
 * contact is created, and a reserved example.com address).
 */
export function testSubmissionFields(preset: EmbedPreset): Record<string, string | number> {
  const base = { name: 'Test lead (CRM test)', email: 'test@example.com' }
  if (preset === 'quote') return { ...base, product: 'Test option', quantity: 1, estimate_total: 100 }
  if (preset === 'contact') return { ...base, message: 'This is a test submission from the CRM.' }
  return { ...base, note: 'This is a test submission from the CRM.' }
}
