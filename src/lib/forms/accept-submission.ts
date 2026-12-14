/**
 * Accept one website-form submission, whichever way it came: the
 * browser script (/api/embed/<public_id>/submit), the business's server
 * (/api/hooks/website/<public_id>) or the dashboard's "Send test
 * submission". One pipeline for all three:
 *
 *   paused form → nothing stored
 *   the workspace's monthly quota → refused
 *   store (a repeat of the submission id merges into the first)
 *   after the reply: the CRM side (contact, lead, deal, tags,
 *   notifications, automations, outbound webhooks), or, for a merge, a
 *   refresh of what the first call made without announcing it again
 *
 * Each endpoint checks its own credentials (site or secret), size and
 * body before calling this. Service role; account_id from the form row.
 * Answers are never logged.
 */

import { after } from 'next/server'
import type { DbClient } from '@/lib/db/types'
import { embedQuotaExceeded, noteEmbedSubmission, storeEmbedSubmission, type EmbedMeta, type StoredEmbedResponse } from './embed-submit'
import { ingestFormResponse, refreshMergedResponse } from './ingest-response'
import type { PublicForm } from './public-form'
import type { EmbedInput } from './website-embed'

export type AcceptResult = { status: 'paused' } | { status: 'quota' } | { status: 'stored'; stored: StoredEmbedResponse }

export async function acceptSubmission(db: DbClient, form: PublicForm, input: EmbedInput, meta: EmbedMeta): Promise<AcceptResult> {
  // Paused (or past its close date / response cap): nothing is stored.
  if (form.state !== 'open') return { status: 'paused' }
  if (await embedQuotaExceeded(db, form.accountId)) {
    console.warn(`[website-form] account ${form.accountId} is over its monthly website-form quota`)
    return { status: 'quota' }
  }

  const stored = await storeEmbedSubmission(db, form, input, meta)
  const id = stored.id
  const tag = meta.origin === 'webhook' ? '[webhook]' : '[embed]'
  if (stored.created) noteEmbedSubmission(form.accountId)
  if (stored.created && !stored.spam) {
    after(async () => {
      const result = await ingestFormResponse(db, form.accountId, id)
      if (result.status === 'failed') console.warn(`${tag} response ${id} will be retried: ${result.error}`)
    })
  } else if (stored.merged) {
    after(async () => {
      const result = await refreshMergedResponse(db, form.accountId, id)
      if (result.status === 'failed') console.warn(`${tag} merged response ${id} not refreshed: ${result.error}`)
    })
  }
  return { status: 'stored', stored }
}
