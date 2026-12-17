/**
 * Leads on the Deals board (migrations 0028, 0030): website-form leads
 * and Meta lead-ad leads.
 *
 * A website-form or Meta lead also gets a deal, so the sales team works it
 * in a pipeline next to every other deal: new leads as they are ingested
 * (src/lib/forms/ingest-response.ts and src/lib/meta/lead-ingest.ts, the
 * form's "Add to Deals" setting), and existing ones with "Add N leads"
 * on the Deals page (/api/deals/form-leads).
 *
 * One deal per lead (deals.lead_id is unique): a retry, a replaced
 * answer or a second import never doubles it. The deal starts with no
 * value, in the form's chosen pipeline and stage (else the workspace's
 * first pipeline and its first stage), assigned to the lead's assignee,
 * linked to the lead's contact, with the answers in its notes.
 *
 * Every query is scoped by account_id: the ingest runs as the service
 * role, the import as the signed-in member (RLS on top).
 */

import type { DbClient } from '@/lib/db/types'
import { isUniqueViolation } from '@/lib/contacts/dedupe'
import { DEFAULT_CURRENCY } from '@/lib/currency'
import { getT } from '@/lib/i18n/translate'
import { WEBSITE_FORM_SOURCE } from '@/lib/meta/leads-query'

/** The lead's columns a deal is made from. */
export const FORM_LEAD_DEAL_COLUMNS =
  'id, source, form_id, website_form_id, contact_id, assigned_to, full_name, phone, email, answers, created_time, status'

/** meta_leads.source values of leads that came from Meta lead ads. */
export const META_LEAD_SOURCES = ['webhook', 'reconcile', 'backfill'] as const
/** Lead sources that open deals: website forms and Meta lead ads (not leads typed in by hand). */
export const DEAL_LEAD_SOURCES = [WEBSITE_FORM_SOURCE, ...META_LEAD_SOURCES] as const

export function isMetaLeadSource(source: string | null | undefined): boolean {
  return (META_LEAD_SOURCES as readonly string[]).includes(source ?? '')
}

export interface FormLeadForDeal {
  id: string
  /** meta_leads.source: website_form, or webhook / reconcile / backfill (Meta). */
  source?: string | null
  /** Meta's lead form id (Meta leads only). */
  form_id?: string | null
  website_form_id: string | null
  contact_id: string | null
  /** auth user id (meta_leads.assigned_to). */
  assigned_to: string | null
  full_name: string | null
  phone: string | null
  email: string | null
  answers: { key: string; label: string; value: string }[] | null
  created_time: string
  status: string
}

export interface DealTarget {
  pipelineId: string
  stageId: string
}

/** Longest notes kept on a deal made from a form. */
export const MAX_DEAL_NOTES = 4000

/**
 * Where a form's deals go: the preferred pipeline and stage when they
 * still exist in this workspace, else the first pipeline (oldest) and
 * its first stage. Null when the workspace has no pipeline with a stage
 * yet (the Deals page creates one on first visit).
 */
export async function dealTarget(
  db: DbClient,
  accountId: string,
  pref: { pipelineId?: string | null; stageId?: string | null } = {},
): Promise<DealTarget | null> {
  let pipelineId: string | null = null
  if (pref.pipelineId) {
    const { data } = await db
      .from('pipelines')
      .select('id')
      .eq('account_id', accountId)
      .eq('id', pref.pipelineId)
      .maybeSingle<{ id: string }>()
    pipelineId = data?.id ?? null
  }
  if (!pipelineId) {
    const { data } = await db
      .from('pipelines')
      .select('id')
      .eq('account_id', accountId)
      .order('created_at', { ascending: true })
      .limit(1)
    pipelineId = ((data as { id: string }[] | null) ?? [])[0]?.id ?? null
  }
  if (!pipelineId) return null

  const { data: stageRows } = await db
    .from('pipeline_stages')
    .select('id, position')
    .eq('pipeline_id', pipelineId)
    .order('position', { ascending: true })
  const stages = (stageRows as { id: string; position: number }[] | null) ?? []
  if (!stages.length) return null
  const stage = (pref.stageId && stages.find((s) => s.id === pref.stageId)) || stages[0]
  return { pipelineId, stageId: stage.id }
}

/** profiles.id for each auth user id (deals.assigned_to points at profiles). */
export async function profileIdsByUser(db: DbClient, accountId: string, userIds: (string | null)[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter((x): x is string => Boolean(x)))]
  if (!ids.length) return new Map()
  const { data } = await db.from('profiles').select('id, user_id').eq('account_id', accountId).in('user_id', ids)
  return new Map(((data as { id: string; user_id: string }[] | null) ?? []).map((p) => [p.user_id, p.id]))
}

/** The workspace's deal currency. */
export async function accountCurrency(db: DbClient, accountId: string): Promise<string> {
  const { data } = await db.from('accounts').select('default_currency').eq('id', accountId).maybeSingle<{ default_currency: string | null }>()
  return data?.default_currency || DEFAULT_CURRENCY
}

/** The deal's title: the person's name, else phone, else email. */
export function formDealTitle(lead: Pick<FormLeadForDeal, 'full_name' | 'phone' | 'email'>, fallback: string): string {
  return (lead.full_name?.trim() || lead.phone || lead.email?.trim() || fallback).slice(0, 200)
}

/** The answer under a field key (or, for website embed forms, the site's own field name). */
export function leadAnswer(answers: FormLeadForDeal['answers'], key: string): string | null {
  const want = key.trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (!want) return null
  const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  const hit = (answers ?? []).find((a) => norm(a?.key) === want) ?? (answers ?? []).find((a) => norm(a?.label) === want)
  const v = hit?.value?.toString().trim()
  return v || null
}

const TITLE_TOKEN = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g

/**
 * A form's deal title template: {{name}} (name, else phone, else email),
 * {{form}} (the form's title) and {{answers.<key>}}. Unknown tokens and
 * missing answers become empty. Falls back to formDealTitle when the
 * template is empty or comes out blank.
 */
export function renderDealTitle(
  template: string,
  lead: Pick<FormLeadForDeal, 'full_name' | 'phone' | 'email' | 'answers'>,
  formTitle: string | null,
  fallback: string,
): string {
  const plain = formDealTitle(lead, fallback)
  if (!template.trim()) return plain
  const out = template
    .replace(TITLE_TOKEN, (_, token: string) => {
      if (token === 'name') return plain
      if (token === 'form') return formTitle ?? ''
      if (token.startsWith('answers.')) return leadAnswer(lead.answers, token.slice('answers.'.length)) ?? ''
      return ''
    })
    .replace(/\s+/g, ' ')
    .trim()
  return (out || plain).slice(0, 200)
}

/** deals.value is numeric(12,2). */
export const MAX_DEAL_VALUE = 9_999_999_999.99

/** An amount as people type it ("₹ 96,000", "96000.50", "1,20,000/-"): a non-negative number, or null. */
export function parseAmount(raw: string | null): number | null {
  if (!raw) return null
  const m = /\d[\d,]*(?:\.\d+)?/.exec(raw.replace(/\s/g, ''))
  if (!m) return null
  const n = Number(m[0].replace(/,/g, ''))
  if (!Number.isFinite(n) || n < 0 || n > MAX_DEAL_VALUE) return null
  return Math.round(n * 100) / 100
}

/** "Website form: Course enquiry" then one "Label: answer" line per answer, capped. */
export function formDealNotes(header: string, answers: FormLeadForDeal['answers']): string {
  const lines = [header]
  for (const a of answers ?? []) {
    const value = (a?.value ?? '').toString().trim()
    if (!value) continue
    lines.push(`${(a.label || a.key).trim()}: ${value}`)
  }
  const text = lines.join('\n')
  return text.length > MAX_DEAL_NOTES ? `${text.slice(0, MAX_DEAL_NOTES - 1)}…` : text
}

/** A closed lead opens a closed deal; everything else starts open. */
export function dealStatusForLead(status: string): 'open' | 'won' | 'lost' {
  return status === 'won' ? 'won' : status === 'lost' ? 'lost' : 'open'
}

export interface OpenDealContext {
  target: DealTarget
  /** Audit owner of the row (deals.user_id): who imported it, or the form's creator. */
  userId: string
  currency: string
  /** The form's title, for the notes. */
  formTitle: string | null
  /** auth user id → profiles.id, for the assignee. */
  profileIds: Map<string, string>
  /** The form's deal title template (see renderDealTitle); '' = the person's name. */
  titleTemplate?: string
  /** The answer that holds the deal's value (e.g. estimate_total); '' = none. */
  valueField?: string
  /** The notes' first line; default "Website form: <form>" (Meta leads: "Meta lead form: <form>"). */
  notesHeader?: string
}

/**
 * Open the deal for one form lead. 'exists' when it already has one
 * (checked first, and again by the unique index on a race).
 */
export async function openFormLeadDeal(
  db: DbClient,
  accountId: string,
  lead: FormLeadForDeal,
  ctx: OpenDealContext,
): Promise<{ status: 'created'; id: string } | { status: 'exists' }> {
  const { data: existing } = await db
    .from('deals')
    .select('id')
    .eq('account_id', accountId)
    .eq('lead_id', lead.id)
    .limit(1)
  if (((existing as unknown[] | null) ?? []).length) return { status: 'exists' }

  const t = getT('Pipelines.formLeads')
  const { data, error } = await db
    .from('deals')
    .insert({
      account_id: accountId,
      user_id: ctx.userId,
      pipeline_id: ctx.target.pipelineId,
      stage_id: ctx.target.stageId,
      contact_id: lead.contact_id,
      lead_id: lead.id,
      form_id: lead.website_form_id,
      title: renderDealTitle(ctx.titleTemplate ?? '', lead, ctx.formTitle, isMetaLeadSource(lead.source) ? t('untitledMeta') : t('untitled')),
      value: (ctx.valueField && parseAmount(leadAnswer(lead.answers, ctx.valueField))) || 0,
      currency: ctx.currency,
      notes: formDealNotes(ctx.notesHeader ?? notesHeaderFor(lead, ctx.formTitle), lead.answers),
      status: dealStatusForLead(lead.status),
      assigned_to: (lead.assigned_to && ctx.profileIds.get(lead.assigned_to)) || null,
      created_at: lead.created_time,
    })
    .select('id')
    .single<{ id: string }>()
  if (error || !data) {
    if (isUniqueViolation(error)) return { status: 'exists' }
    throw new Error(error?.message ?? 'deal insert failed')
  }
  return { status: 'created', id: data.id }
}

/**
 * A merged submission (a later step of a multi-step form or calculator)
 * may bring what the deal lacked when it opened: its contact, and the
 * value from the form's "Deal value from" field. Fills only those, and
 * only on an open deal that has none yet; never overwrites what someone
 * set by hand. Returns whether anything changed.
 */
export async function refreshLeadDeal(
  db: DbClient,
  accountId: string,
  lead: Pick<FormLeadForDeal, 'id' | 'contact_id' | 'answers'>,
  valueField: string,
): Promise<boolean> {
  const { data } = await db
    .from('deals')
    .select('id, value, contact_id, status')
    .eq('account_id', accountId)
    .eq('lead_id', lead.id)
    .maybeSingle<{ id: string; value: number | string | null; contact_id: string | null; status: string }>()
  if (!data || data.status !== 'open') return false
  const patch: Record<string, unknown> = {}
  if (!data.contact_id && lead.contact_id) patch.contact_id = lead.contact_id
  const value = valueField ? parseAmount(leadAnswer(lead.answers, valueField)) : null
  if (value && !Number(data.value)) patch.value = value
  if (!Object.keys(patch).length) return false
  const { error } = await db.from('deals').update(patch).eq('account_id', accountId).eq('id', data.id)
  if (error) throw new Error(error.message)
  return true
}

/** "Website form: Contact us" / "Meta lead form: Summer offer". */
export function notesHeaderFor(lead: Pick<FormLeadForDeal, 'source'>, formTitle: string | null): string {
  const t = getT('Pipelines.formLeads')
  return isMetaLeadSource(lead.source)
    ? t('metaNotesHeader', { form: formTitle ?? t('aMetaForm') })
    : t('notesHeader', { form: formTitle ?? t('aForm') })
}

/**
 * Open the deal for one stored lead, where its source says (a form's or
 * Meta form's pipeline and stage, else the first pipeline). Best-effort
 * callers (the ingests) catch and log. Read after the insert, so the deal
 * gets the assignee the auto-assign trigger chose.
 */
export async function openDealForLead(
  db: DbClient,
  accountId: string,
  leadId: string,
  opts: {
    pipelineId?: string | null
    stageId?: string | null
    userId: string
    formTitle: string | null
    titleTemplate?: string
    valueField?: string
  },
): Promise<'created' | 'exists' | 'no_pipeline' | 'missing'> {
  const target = await dealTarget(db, accountId, { pipelineId: opts.pipelineId, stageId: opts.stageId })
  if (!target) return 'no_pipeline'
  const { data } = await db.from('meta_leads').select(FORM_LEAD_DEAL_COLUMNS).eq('account_id', accountId).eq('id', leadId).maybeSingle()
  const lead = data as unknown as FormLeadForDeal | null
  if (!lead) return 'missing'
  const r = await openFormLeadDeal(db, accountId, lead, {
    target,
    userId: opts.userId,
    currency: await accountCurrency(db, accountId),
    formTitle: opts.formTitle,
    profileIds: await profileIdsByUser(db, accountId, [lead.assigned_to]),
    titleTemplate: opts.titleTemplate,
    valueField: opts.valueField,
  })
  return r.status
}

/**
 * The form name each lead came from, by lead id: the website form's title
 * or the Meta lead form's name. Leads whose form is gone are left out.
 */
export async function leadFormTitles(
  db: DbClient,
  accountId: string,
  leads: Pick<FormLeadForDeal, 'id' | 'source' | 'form_id' | 'website_form_id'>[],
): Promise<Map<string, string>> {
  const websiteIds = [...new Set(leads.map((l) => l.website_form_id).filter((x): x is string => Boolean(x)))]
  const metaIds = [
    ...new Set(leads.filter((l) => isMetaLeadSource(l.source)).map((l) => l.form_id).filter((x): x is string => Boolean(x))),
  ]
  const [web, meta] = await Promise.all([
    websiteIds.length
      ? db.from('forms').select('id, title').eq('account_id', accountId).in('id', websiteIds)
      : Promise.resolve({ data: [] }),
    metaIds.length
      ? db.from('meta_lead_forms').select('form_id, name').eq('account_id', accountId).in('form_id', metaIds)
      : Promise.resolve({ data: [] }),
  ])
  const webTitles = new Map(((web.data ?? []) as { id: string; title: string }[]).map((f) => [f.id, f.title]))
  const metaNames = new Map(
    ((meta.data ?? []) as { form_id: string; name: string | null }[]).filter((f) => f.name).map((f) => [f.form_id, f.name as string]),
  )
  const out = new Map<string, string>()
  for (const l of leads) {
    const title = isMetaLeadSource(l.source)
      ? l.form_id ? metaNames.get(l.form_id) : undefined
      : l.website_form_id ? webTitles.get(l.website_form_id) : undefined
    if (title) out.set(l.id, title)
  }
  return out
}

/** Website-form and Meta leads (not marked invalid) that have no deal yet, oldest first, at most `limit`. */
export async function leadsWithoutDeal(db: DbClient, accountId: string, limit: number): Promise<FormLeadForDeal[]> {
  const [leadsRes, dealsRes] = await Promise.all([
    db
      .from('meta_leads')
      .select(FORM_LEAD_DEAL_COLUMNS)
      .eq('account_id', accountId)
      .in('source', [...DEAL_LEAD_SOURCES])
      .neq('status', 'invalid')
      .order('created_time', { ascending: true })
      .limit(10_000),
    db.from('deals').select('lead_id').eq('account_id', accountId).not('lead_id', 'is', null).limit(10_000),
  ])
  if (leadsRes.error) throw new Error(leadsRes.error.message)
  if (dealsRes.error) throw new Error(dealsRes.error.message)
  const done = new Set(((dealsRes.data as { lead_id: string }[] | null) ?? []).map((d) => d.lead_id))
  return ((leadsRes.data as unknown as FormLeadForDeal[] | null) ?? []).filter((l) => !done.has(l.id)).slice(0, limit)
}
