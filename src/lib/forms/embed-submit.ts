/**
 * Storing one website-embed submission (src/lib/forms/website-embed.ts)
 * as a form response. Shared by the public endpoint
 * (/api/embed/<public_id>/submit) and the dashboard's "Send test
 * submission". Service role; account_id always comes from the form row.
 *
 * Idempotent per submission id: the script's id is stored as
 * form_responses.external_id (unique per form), so a retried or
 * double-fired submit finds the first response instead of making a
 * second one. Answers are never logged.
 */

import type { DbClient } from '@/lib/db/types'
import { isUniqueViolation } from '@/lib/contacts/dedupe'
import { getT } from '@/lib/i18n/translate'
import { loadPublicAccount, type PublicForm } from './public-form'
import { hashIp } from './public-secrets'
import { newReference } from './schema'
import { contactFromAnswers, spamReason, type SpamReason } from './submission'
import { embedAnswers, type EmbedInput } from './website-embed'

export interface StoredEmbedResponse {
  id: string
  reference: string | null
  /** False when this submission id was already stored (nothing new to ingest). */
  created: boolean
  spam: SpamReason | null
}

export interface EmbedMeta {
  ip: string
  userAgent: string | null
  /** Skip the honeypot / timing checks (the dashboard's test submission). */
  trusted?: boolean
}

async function existing(db: DbClient, form: PublicForm, externalId: string) {
  const { data, error } = await db
    .from('form_responses')
    .select('id, reference, status')
    .eq('account_id', form.accountId)
    .eq('form_id', form.id)
    .eq('external_id', externalId)
    .maybeSingle<{ id: string; reference: string | null; status: string }>()
  if (error) throw new Error(error.message)
  return data
}

export async function storeEmbedSubmission(
  db: DbClient,
  form: PublicForm,
  input: EmbedInput,
  meta: EmbedMeta,
): Promise<StoredEmbedResponse> {
  if (input.submissionId) {
    const found = await existing(db, form, input.submissionId)
    if (found) return { id: found.id, reference: found.reference, created: false, spam: found.status === 'spam' ? 'honeypot' : null }
  }

  const { schema, answers } = embedAnswers(input.fields, getT('Forms.embed')('otherDetails'))
  const account = await loadPublicAccount(db, form.accountId)
  const contact = contactFromAnswers(schema, form.settings, answers, account.countryCode)
  const spam = meta.trusted ? null : spamReason(input)
  const row = {
    account_id: form.accountId,
    form_id: form.id,
    origin: 'embed',
    external_id: input.submissionId,
    answers,
    form_version: Math.max(1, form.version),
    schema_snapshot: schema,
    name: contact.name,
    email: contact.email,
    phone: contact.phone,
    phone_raw: contact.phoneRaw,
    whatsapp_consent: null,
    consent_text: null,
    utm: input.utm,
    page_url: input.pageUrl,
    referrer: input.referrer,
    ip_hash: meta.ip === 'unknown' ? null : hashIp(meta.ip),
    user_agent: meta.userAgent?.slice(0, 500) ?? null,
    status: spam ? 'spam' : 'new',
    spam_reason: spam,
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = newReference()
    const { data, error } = await db
      .from('form_responses')
      .insert({ ...row, reference })
      .select('id')
      .single<{ id: string }>()
    if (!error && data) return { id: data.id, reference, created: true, spam }
    if (!isUniqueViolation(error)) throw new Error(error?.message ?? 'insert failed')
    // Either the reference clashed (try another) or this submission id
    // was stored by a request that raced this one (return that one).
    if (input.submissionId) {
      const found = await existing(db, form, input.submissionId)
      if (found) return { id: found.id, reference: found.reference, created: false, spam: found.status === 'spam' ? 'honeypot' : null }
    }
  }
  throw new Error('reference clash')
}
