/**
 * Storing one website-form submission (src/lib/forms/website-embed.ts)
 * as a form response. Shared, through acceptSubmission
 * (accept-submission.ts), by the script's endpoint
 * (/api/embed/<public_id>/submit), the server webhook
 * (/api/hooks/website/<public_id>) and the dashboard's "Send test
 * submission". Service role; account_id always comes from the form row.
 *
 * Idempotent per submission id: the script's id is stored as
 * form_responses.external_id (unique per form). A later call with the
 * same id (a multi-step form, a calculator updating its estimate) merges
 * into that response, the latest value per field winning, for up to
 * MERGE_WINDOW_MS after the first call; after that it is ignored.
 * Answers are never logged.
 */

import type { DbClient } from '@/lib/db/types'
import { isUniqueViolation } from '@/lib/contacts/dedupe'
import { getT } from '@/lib/i18n/translate'
import { loadPublicAccount, type PublicForm } from './public-form'
import { hashIp } from './public-secrets'
import { newReference, parseFormSchema, type AnswerValue } from './schema'
import { contactFromAnswers, spamReason, type SpamReason } from './submission'
import {
  EMBED_MAX_FIELDS,
  embedAnswers,
  embedEntries,
  entriesFromSnapshot,
  mergeEntries,
  type EmbedEntry,
  type EmbedInput,
} from './website-embed'

/** Where a website submission came from (form_responses.origin). */
export type WebsiteOrigin = 'embed' | 'webhook'
/** Both website paths, for the quota and the dashboard's counts. */
export const WEBSITE_ORIGINS: readonly WebsiteOrigin[] = ['embed', 'webhook']

/** How long after the first call a submission id still merges. */
export const MERGE_WINDOW_MS = 24 * 60 * 60_000

export interface StoredEmbedResponse {
  id: string
  reference: string | null
  /** False when this submission id was already stored. */
  created: boolean
  /** True when this call merged new values into the stored response. */
  merged: boolean
  spam: SpamReason | null
}

export interface EmbedMeta {
  ip: string
  userAgent: string | null
  /** The dashboard's test submission: no honeypot / timing checks, and marked as a test. */
  test?: boolean
  now?: Date
  /** 'webhook' for the server path. Default 'embed' (the script). */
  origin?: WebsiteOrigin
  /** The server path: no honeypot / timing checks (a server has neither). */
  skipSpam?: boolean
  /** When it happened, as the sender says (already checked to be believable). */
  submittedAt?: Date | null
  /** Fields kept per response (the webhook keeps more than the script). */
  maxFields?: number
}

interface ExistingRow {
  id: string
  reference: string | null
  status: string
  answers: Record<string, AnswerValue>
  schema_snapshot: unknown
  submitted_at: string
}

async function existing(db: DbClient, form: PublicForm, externalId: string): Promise<ExistingRow | null> {
  const { data, error } = await db
    .from('form_responses')
    .select('id, reference, status, answers, schema_snapshot, submitted_at')
    .eq('account_id', form.accountId)
    .eq('form_id', form.id)
    .eq('external_id', externalId)
    .maybeSingle<ExistingRow>()
  if (error) throw new Error(error.message)
  return data
}

/** The answers, snapshot and contact columns of a response made of these entries. */
function responseContent(form: PublicForm, entries: EmbedEntry[], countryCode: string) {
  const t = getT('Forms.embed')
  const { schema, answers } = embedAnswers(entries, {
    otherTitle: t('otherDetails'),
    notesTitle: t('notesSection'),
    mapping: form.settings.embed_mapping,
    consentText: form.settings.consent_text,
  })
  const contact = contactFromAnswers(schema, form.settings, answers, countryCode)
  return {
    answers,
    schema_snapshot: schema,
    name: contact.name,
    email: contact.email,
    phone: contact.phone,
    phone_raw: contact.phoneRaw,
    whatsapp_consent: contact.whatsappConsent,
    consent_text: contact.consentText,
  }
}

async function merge(
  db: DbClient,
  form: PublicForm,
  found: ExistingRow,
  input: EmbedInput,
  now: Date,
  maxFields: number,
): Promise<StoredEmbedResponse> {
  const unchanged = { id: found.id, reference: found.reference, created: false, merged: false, spam: null }
  if (found.status === 'spam') return { ...unchanged, spam: 'honeypot' }
  if (!input.fields.length || now.getTime() - Date.parse(found.submitted_at) > MERGE_WINDOW_MS) return unchanged
  const schema = parseFormSchema(found.schema_snapshot)
  if (!schema) return unchanged
  const entries = mergeEntries(entriesFromSnapshot(schema, found.answers ?? {}), embedEntries(input), maxFields)
  const account = await loadPublicAccount(db, form.accountId)
  const content = responseContent(form, entries, account.countryCode)
  const { error } = await db
    .from('form_responses')
    .update({ ...content, merged_at: now.toISOString() })
    .eq('account_id', form.accountId)
    .eq('id', found.id)
  if (error) throw new Error(error.message)
  return { ...unchanged, merged: true }
}

export async function storeEmbedSubmission(
  db: DbClient,
  form: PublicForm,
  input: EmbedInput,
  meta: EmbedMeta,
): Promise<StoredEmbedResponse> {
  const now = meta.now ?? new Date()
  const spam = meta.test || meta.skipSpam ? null : spamReason(input)
  const maxFields = meta.maxFields ?? EMBED_MAX_FIELDS
  if (input.submissionId) {
    const found = await existing(db, form, input.submissionId)
    // A later call that trips the spam checks never changes what was stored.
    if (found) return spam ? { id: found.id, reference: found.reference, created: false, merged: false, spam } : merge(db, form, found, input, now, maxFields)
  }

  const account = await loadPublicAccount(db, form.accountId)
  const content = responseContent(form, embedEntries(input), account.countryCode)
  const row = {
    account_id: form.accountId,
    form_id: form.id,
    origin: meta.origin ?? 'embed',
    external_id: input.submissionId,
    ...(meta.submittedAt ? { submitted_at: meta.submittedAt.toISOString() } : {}),
    ...content,
    form_version: Math.max(1, form.version),
    utm: input.utm,
    page_url: input.pageUrl,
    referrer: input.referrer,
    ip_hash: meta.ip === 'unknown' ? null : hashIp(meta.ip),
    user_agent: meta.userAgent?.slice(0, 500) ?? null,
    status: spam ? 'spam' : 'new',
    spam_reason: spam,
    is_test: Boolean(meta.test),
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = newReference()
    const { data, error } = await db
      .from('form_responses')
      .insert({ ...row, reference })
      .select('id')
      .single<{ id: string }>()
    if (!error && data) return { id: data.id, reference, created: true, merged: false, spam }
    if (!isUniqueViolation(error)) throw new Error(error?.message ?? 'insert failed')
    // Either the reference clashed (try another) or this submission id
    // was stored by a request that raced this one (merge into that one).
    if (input.submissionId) {
      const found = await existing(db, form, input.submissionId)
      if (found) return spam ? { id: found.id, reference: found.reference, created: false, merged: false, spam } : merge(db, form, found, input, now, maxFields)
    }
  }
  throw new Error('reference clash')
}

// ── Monthly quota ─────────────────────────────────────────────────────

/** Website-form submissions one workspace may receive per calendar month (UTC). */
export function monthlyEmbedQuota(env: Record<string, string | undefined> = process.env): number {
  const n = Number(env.EMBED_MONTHLY_QUOTA)
  return Number.isInteger(n) && n > 0 ? n : 10_000
}

/** Counts are re-read at most this often per workspace (between, they are kept up to date here). */
const QUOTA_CACHE_MS = 60_000
const quotaCache = new Map<string, { month: string; count: number; at: number }>()

/** Test-only. */
export function resetQuotaCache() {
  quotaCache.clear()
}

/**
 * Has this workspace used its monthly quota of website-form submissions?
 * Spam counts too (a flood is what the quota is for). The count is read
 * from the database at most once a minute per workspace; `noteEmbedSubmission`
 * keeps it current in between.
 */
export async function embedQuotaExceeded(db: DbClient, accountId: string, now: Date = new Date(), quota = monthlyEmbedQuota()) {
  const month = now.toISOString().slice(0, 7)
  const cached = quotaCache.get(accountId)
  if (cached && cached.month === month && now.getTime() - cached.at < QUOTA_CACHE_MS) return cached.count >= quota
  const { count, error } = await db
    .from('form_responses')
    .select('id', { count: 'exact', head: true })
    .eq('account_id', accountId)
    .in('origin', [...WEBSITE_ORIGINS])
    .gte('submitted_at', `${month}-01T00:00:00.000Z`)
  // Can't count: don't refuse real leads over it.
  if (error || count === null) return false
  quotaCache.set(accountId, { month, count, at: now.getTime() })
  return count >= quota
}

export function noteEmbedSubmission(accountId: string) {
  const cached = quotaCache.get(accountId)
  if (cached) cached.count++
}

