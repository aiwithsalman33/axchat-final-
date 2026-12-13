/**
 * Server side of the `form_submitted` automation trigger: the response's
 * answers for the trigger's answer filter, the form tokens a template can
 * use, and the guard rails for switching a form rule on.
 *
 * Service-role code: every query is scoped by account_id. Answers are
 * read into memory only, never logged.
 */

import type { DbClient } from '@/lib/db/types'
import { getT } from '@/lib/i18n/translate'
import { ANSWER_TOKEN_PREFIX, firstName, type LeadVars } from '@/lib/meta/lead-auto-message-config'
import { displayValue } from './answers'
import { parseFormTriggerConfig } from './form-trigger-config'
import { answerFields, parseFormSchema, parseFormSettings, type AnswerValue, type FormSchema } from './schema'
import { logText } from './log'

interface ResponseRow {
  form_id: string
  answers: Record<string, AnswerValue> | null
  schema_snapshot: unknown
  name: string | null
}

async function loadResponse(db: DbClient, accountId: string, responseId: string): Promise<ResponseRow | null> {
  const { data, error } = await db
    .from('form_responses')
    .select('form_id, answers, schema_snapshot, name')
    .eq('account_id', accountId)
    .eq('id', responseId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return (data as ResponseRow | null) ?? null
}

/** The response's stored answers, for the trigger's answer filter (null when gone). */
export async function responseAnswersForTrigger(
  db: DbClient,
  accountId: string,
  responseId: string | undefined,
): Promise<Record<string, unknown> | null> {
  if (!responseId) return null
  try {
    return (await loadResponse(db, accountId, responseId))?.answers ?? null
  } catch (err) {
    console.warn('[forms] trigger answers failed:', logText(err))
    return null
  }
}

/**
 * Form tokens for a run: `form.title`, `first_name` and one
 * `answer.<fieldId>` per answered question (option labels, not ids).
 * Null when the run has no response, or it's gone.
 */
export async function formVarsForRun(db: DbClient, accountId: string, responseId: string | undefined): Promise<LeadVars | null> {
  if (!responseId) return null
  const response = await loadResponse(db, accountId, responseId)
  if (!response) return null
  const { data: form } = await db
    .from('forms')
    .select('title')
    .eq('account_id', accountId)
    .eq('id', response.form_id)
    .maybeSingle()
  const schema: FormSchema = parseFormSchema(response.schema_snapshot) ?? { sections: [] }
  const yes = getT('Forms')('answerYes')
  const vars: LeadVars = {
    'form.title': (form as { title: string } | null)?.title ?? null,
    first_name: firstName(response.name),
  }
  for (const f of answerFields(schema)) {
    if (f.type === 'file_upload') continue
    const value = displayValue(f, response.answers?.[f.id], yes)
    if (value) vars[`${ANSWER_TOKEN_PREFIX}${f.id}`] = value.slice(0, 1024)
  }
  return vars
}

/**
 * Text variables for a form run's messages, deal titles and webhooks:
 * `form.title`, `lead.name` / `lead.phone` / `lead.email` (the lead's,
 * else the response's) and `answers.<key>` for every answer, by field id
 * and by its label in snake case (a website embed form's own field
 * names). Null when the run has no response, or it's gone.
 */
export async function formTextVarsForRun(
  db: DbClient,
  accountId: string,
  ctx: { form_response_id?: string; lead_id?: string },
): Promise<Record<string, string> | null> {
  if (!ctx.form_response_id) return null
  const { data, error } = await db
    .from('form_responses')
    .select('form_id, answers, schema_snapshot, name, email, phone, phone_raw')
    .eq('account_id', accountId)
    .eq('id', ctx.form_response_id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  const response = data as (ResponseRow & { email: string | null; phone: string | null; phone_raw: string | null }) | null
  if (!response) return null
  const [formRes, leadRes] = await Promise.all([
    db.from('forms').select('title').eq('account_id', accountId).eq('id', response.form_id).maybeSingle(),
    ctx.lead_id
      ? db.from('meta_leads').select('full_name, phone, phone_raw, email').eq('account_id', accountId).eq('id', ctx.lead_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const lead = leadRes.data as { full_name: string | null; phone: string | null; phone_raw: string | null; email: string | null } | null
  const vars: Record<string, string> = {
    'form.title': (formRes.data as { title: string } | null)?.title ?? '',
    'lead.name': lead?.full_name ?? response.name ?? '',
    'lead.phone': lead?.phone ?? lead?.phone_raw ?? response.phone ?? response.phone_raw ?? '',
    'lead.email': lead?.email ?? response.email ?? '',
  }
  const schema: FormSchema = parseFormSchema(response.schema_snapshot) ?? { sections: [] }
  const yes = getT('Forms')('answerYes')
  for (const f of answerFields(schema)) {
    const value = displayValue(f, response.answers?.[f.id], yes).slice(0, 1024)
    if (!value) continue
    vars[`answers.${f.id}`] = value
    const byLabel = `answers.${f.label.trim().toLowerCase().replace(/[\s-]+/g, '_')}`
    if (f.label.trim() && !(byLabel in vars)) vars[byLabel] = value
  }
  return vars
}

interface StepNode {
  step_type: string
  step_config: Record<string, unknown>
  branches?: { yes?: StepNode[]; no?: StepNode[] }
}

const SEND_STEPS = new Set(['send_message', 'send_buttons', 'send_list', 'send_template'])

/** Does the rule send anything on WhatsApp (in any branch)? */
export function sendsWhatsApp(steps: StepNode[]): boolean {
  return (Array.isArray(steps) ? steps : []).some(
    (s) => SEND_STEPS.has(s.step_type) || sendsWhatsApp(s.branches?.yes ?? []) || sendsWhatsApp(s.branches?.no ?? []),
  )
}

interface FormCheckRow {
  id: string
  title: string
  settings: unknown
  schema: unknown
  published_schema: unknown
}

/** A WhatsApp consent box on the form (the live version, else the draft). */
export function hasWhatsAppConsent(form: Pick<FormCheckRow, 'schema' | 'published_schema'>): boolean {
  const schema = parseFormSchema(form.published_schema ?? form.schema)
  return Boolean(schema && answerFields(schema).some((f) => f.type === 'consent' && f.whatsapp))
}

/**
 * Form-specific guard rails for switching a `form_submitted` rule on that
 * sends WhatsApp messages. The first message goes to someone who has not
 * written to the business, so it is a template sent through the lead
 * (consent, duplicate checks, status): every picked form must exist,
 * create leads, and, when the rule asks for consent, have a WhatsApp
 * consent box. Rules that send nothing (tags, webhooks) need none of it.
 */
export async function formRuleActivationIssues(
  db: DbClient,
  accountId: string,
  triggerConfig: unknown,
  steps: StepNode[],
): Promise<{ path: string; message: string }[]> {
  if (!sendsWhatsApp(steps)) return []
  const cfg = parseFormTriggerConfig(triggerConfig)
  if (!cfg.formIds.length) return []
  const tv = getT('Validation.automations')
  const { data, error } = await db
    .from('forms')
    .select('id, title, settings, schema, published_schema')
    .eq('account_id', accountId)
    .in('id', cfg.formIds)
    .is('deleted_at', null)
  if (error) throw new Error(error.message)
  const forms = new Map(((data ?? []) as FormCheckRow[]).map((f) => [f.id, f]))
  const issues: { path: string; message: string }[] = []
  for (const id of cfg.formIds) {
    const form = forms.get(id)
    if (!form) {
      issues.push({ path: 'trigger.form_ids', message: tv('formMissing') })
      continue
    }
    if (!parseFormSettings(form.settings).create_lead) {
      issues.push({ path: 'trigger.form_ids', message: tv('formNoLeads', { form: form.title }) })
    }
    if (cfg.requireConsent && !hasWhatsAppConsent(form)) {
      issues.push({ path: 'trigger.form_ids', message: tv('formNoConsent', { form: form.title }) })
    }
  }
  return issues
}
