/**
 * Responses of every form in one file (Forms page → Download responses).
 * Pure: the route (/api/forms/export) fetches the rows, forms and leads.
 *
 * A "Form" column first, then the same fixed columns as one form's export
 * (src/lib/forms/responses-export.ts), then one column per question.
 * Questions from different forms with the same wording share a column
 * ("Name" on two forms is one column); past MAX_QUESTION_COLUMNS the rest
 * go into "Other answers" as "Question: answer" pairs, so nothing is lost.
 */

import type { Cell } from '@/lib/export/csv'
import { formatExportTime } from '@/lib/meta/leads-export'
import { EXPORT_ANSWER_SEPARATOR, FIXED_COLUMNS, type Translate } from './responses-export'
import { answerText, type ResponseRow } from './responses-query'
import type { ResponseLead } from './responses-api'
import { answerFields, parseFormSchema, type FormSchema } from './schema'

export const MAX_QUESTION_COLUMNS = 80

export interface AllResponsesContext {
  formTitle: Map<string, string>
  leads: Map<string, ResponseLead>
  /** auth user id → name. */
  memberName: Map<string, string | null>
  /** Forms.export translator. */
  t: Translate
  /** Leads.export translator, for lead and message statuses. */
  tLeads: Translate
  tz: string
}

function safe(t: Translate, key: string): string {
  try {
    return t(key)
  } catch {
    return key.split('.').pop() ?? key
  }
}

const norm = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase()

/** The table: headers, then one row per response (in the order given). */
export function buildAllResponsesExport(rows: readonly ResponseRow[], ctx: AllResponsesContext): { headers: string[]; rows: Cell[][] } {
  const yes = safe(ctx.t, 'yes')
  const schemas = new Map<string, FormSchema | null>()
  const schemaOf = (r: ResponseRow) => {
    const key = `${r.form_id}:${r.form_version}`
    if (!schemas.has(key)) schemas.set(key, parseFormSchema(r.schema_snapshot))
    return schemas.get(key) ?? null
  }

  // Question columns by wording, in order of first appearance.
  const columns = new Map<string, string>()
  for (const r of rows) {
    const schema = schemaOf(r)
    if (!schema) continue
    for (const f of answerFields(schema)) {
      const label = f.label.trim() || f.id
      const key = norm(label)
      if (!columns.has(key) && columns.size < MAX_QUESTION_COLUMNS) columns.set(key, label)
    }
  }
  const keys = [...columns.keys()]

  const headers = [
    safe(ctx.t, 'columns.form'),
    ...FIXED_COLUMNS.map((k) => safe(ctx.t, `columns.${k}`)),
    ...keys.map((k) => columns.get(k) ?? k),
    safe(ctx.t, 'columns.otherAnswers'),
  ]

  const out = rows.map((r): Cell[] => {
    const lead = r.lead_id ? ctx.leads.get(r.lead_id) : undefined
    const schema = schemaOf(r)
    const byKey = new Map<string, string>()
    const other: string[] = []
    for (const f of schema ? answerFields(schema) : []) {
      const label = f.label.trim() || f.id
      const text = answerText(schema, { id: f.id, label, field: f, removed: false }, r.answers, yes, EXPORT_ANSWER_SEPARATOR)
      if (!text) continue
      const key = norm(label)
      if (columns.has(key) && !byKey.has(key)) byKey.set(key, text)
      else other.push(`${label}: ${text}`)
    }
    return [
      ctx.formTitle.get(r.form_id) ?? '',
      formatExportTime(r.submitted_at, ctx.tz),
      r.reference,
      r.name,
      r.phone ?? r.phone_raw,
      r.email,
      safe(ctx.t, `status.${r.status}`),
      lead ? safe(ctx.tLeads, `status.${lead.status}`) : '',
      lead?.assigned_to ? (ctx.memberName.get(lead.assigned_to) ?? '') : '',
      lead?.auto_message_status ? safe(ctx.tLeads, `autoMessage.${lead.auto_message_status}`) : '',
      r.whatsapp_consent === null ? '' : r.whatsapp_consent ? yes : safe(ctx.t, 'no'),
      r.utm?.utm_source ?? '',
      r.utm?.utm_medium ?? '',
      r.utm?.utm_campaign ?? '',
      ...keys.map((k) => byKey.get(k) ?? ''),
      other.join(EXPORT_ANSWER_SEPARATOR),
    ]
  })
  return { headers, rows: out }
}

/** Index of the phone column (kept as text in CSV): after "Form". */
export const ALL_RESPONSES_PHONE_INDEX = 1 + FIXED_COLUMNS.indexOf('phone')
