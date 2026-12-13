/**
 * Deals export (CSV / Excel) with the Deals page's filters: pipeline,
 * stage, status, source (website form, Meta lead or other), website form, assignee,
 * created date range and a title / contact search. Parsing and the table
 * are pure; the route (/api/deals/export) reads the rows with the
 * caller's RLS client, always filtered by account_id.
 */

import type { Cell } from '@/lib/export/csv'
import { dayStartIso } from '@/lib/meta/leads-query'
import { formatExportTime, type ExportFormat } from '@/lib/meta/leads-export'
import { DEAL_SOURCE_FILTERS, dealSource, type DealSourceFilter } from './deal-source'

export const DEAL_STATUSES = ['open', 'won', 'lost'] as const
export type DealStatusFilter = (typeof DEAL_STATUSES)[number]
export const DEAL_SOURCES = DEAL_SOURCE_FILTERS
export type { DealSourceFilter }

export interface DealsExportQuery {
  pipelineId: string | null
  stageId: string | null
  status: DealStatusFilter | null
  /** form = a website-form lead's deal; meta = a Meta lead's; other = by hand, by an automation or from a manual lead. */
  source: DealSourceFilter | null
  formId: string | null
  /** A member's profile id (deals.assigned_to), or 'none'. */
  assignee: string | null
  /** Inclusive YYYY-MM-DD, compared with created_at in the caller's time zone. */
  from: string | null
  to: string | null
  q: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/

function validDay(s: string | null): boolean {
  return !s || (DAY.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)))
}

/** null = a parameter is malformed (the route answers 400). `assigned=me` needs `meProfileId`. */
export function parseDealsExportQuery(params: URLSearchParams, opts: { meProfileId?: string | null } = {}): DealsExportQuery | null {
  const uuidOrNull = (key: string): string | null | undefined => {
    const v = params.get(key)
    if (!v) return null
    return UUID.test(v) ? v : undefined
  }
  const pipelineId = uuidOrNull('pipeline')
  const stageId = uuidOrNull('stage')
  const formId = uuidOrNull('form')
  if (pipelineId === undefined || stageId === undefined || formId === undefined) return null

  const status = params.get('status') || null
  if (status && !(DEAL_STATUSES as readonly string[]).includes(status)) return null
  const source = params.get('source') || null
  if (source && !(DEAL_SOURCES as readonly string[]).includes(source)) return null

  const rawAssigned = params.get('assigned') || null
  let assignee: string | null = null
  if (rawAssigned === 'me') {
    if (!opts.meProfileId) return null
    assignee = opts.meProfileId
  } else if (rawAssigned === 'none') assignee = 'none'
  else if (rawAssigned) {
    if (!UUID.test(rawAssigned)) return null
    assignee = rawAssigned
  }

  const from = params.get('from') || null
  const to = params.get('to') || null
  if (!validDay(from) || !validDay(to) || (from && to && to < from)) return null

  // Letters, digits, spaces and a few separators: safe inside a PostgREST ilike.
  const q =
    (params.get('q') ?? '')
      .replace(/[^\p{L}\p{M}\p{N} @+.\-']/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || null

  return {
    pipelineId,
    stageId,
    status: status as DealStatusFilter | null,
    source: source as DealSourceFilter | null,
    formId,
    assignee,
    from,
    to,
    q,
  }
}

// Loosely typed: PostgREST builders differ between our clients.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Builder = any

/** The filters on a `from('deals').select(…)` builder, newest first. */
export function applyDealFilters(query: Builder, accountId: string, f: DealsExportQuery, tz = 'UTC'): Builder {
  let q = query.eq('account_id', accountId)
  if (f.pipelineId) q = q.eq('pipeline_id', f.pipelineId)
  if (f.stageId) q = q.eq('stage_id', f.stageId)
  if (f.status) q = q.eq('status', f.status)
  if (f.source === 'form') q = q.eq('lead_source', 'website_form')
  if (f.source === 'meta') q = q.eq('lead_source', 'meta')
  if (f.source === 'other') q = q.or('lead_source.is.null,lead_source.eq.manual')
  if (f.formId) q = q.eq('form_id', f.formId)
  if (f.assignee === 'none') q = q.is('assigned_to', null)
  else if (f.assignee) q = q.eq('assigned_to', f.assignee)
  if (f.from) q = q.gte('created_at', dayStartIso(f.from, tz))
  if (f.to) {
    const next = new Date(Date.parse(`${f.to}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
    q = q.lt('created_at', dayStartIso(next, tz))
  }
  if (f.q) q = q.ilike('title', `*${f.q}*`)
  return q.order('created_at', { ascending: false }).order('id', { ascending: false })
}

export const DEAL_EXPORT_COLUMNS =
  'id, title, value, currency, status, notes, expected_close_date, created_at, closed_at, pipeline_id, stage_id, ' +
  'assigned_to, contact_id, lead_id, form_id, lead_source, contact:contacts(name, phone, email, company)'

export interface ExportDealRow {
  id: string
  title: string
  value: number | string | null
  currency: string | null
  status: string | null
  notes: string | null
  expected_close_date: string | null
  created_at: string
  closed_at: string | null
  pipeline_id: string
  stage_id: string
  assigned_to: string | null
  contact_id: string | null
  lead_id: string | null
  form_id: string | null
  lead_source?: string | null
  contact: { name: string | null; phone: string | null; email: string | null; company: string | null } | null
}

export interface DealExportLookups {
  pipelineName: Map<string, string>
  stageName: Map<string, string>
  /** profiles.id → name. */
  memberName: Map<string, string | null>
  formName: Map<string, string>
}

export type Translate = (key: string) => string

/** Column keys, in order (message keys under Pipelines.export.columns). */
export const DEAL_EXPORT_KEYS = [
  'title',
  'pipeline',
  'stage',
  'status',
  'value',
  'currency',
  'contact',
  'phone',
  'email',
  'company',
  'assignedTo',
  'source',
  'form',
  'expectedClose',
  'createdAt',
  'closedAt',
  'notes',
] as const

export function buildDealExport(
  rows: readonly ExportDealRow[],
  l: DealExportLookups,
  t: Translate,
  tz: string,
): { headers: string[]; rows: Cell[][] } {
  const safe = (key: string) => {
    try {
      return t(key)
    } catch {
      return key.split('.').pop() ?? key
    }
  }
  const headers = DEAL_EXPORT_KEYS.map((k) => safe(`columns.${k}`))
  const out = rows.map((r): Cell[] => {
    const source = dealSource(r)
    const value = typeof r.value === 'string' ? Number(r.value) : r.value
    return [
      r.title,
      l.pipelineName.get(r.pipeline_id) ?? '',
      l.stageName.get(r.stage_id) ?? '',
      r.status ? safe(`status.${r.status}`) : '',
      Number.isFinite(value) ? (value as number) : '',
      r.currency ?? '',
      r.contact?.name ?? '',
      r.contact?.phone ?? '',
      r.contact?.email ?? '',
      r.contact?.company ?? '',
      r.assigned_to ? (l.memberName.get(r.assigned_to) ?? '') : '',
      source === 'form' ? safe('sourceForm') : source === 'meta' ? safe('sourceMeta') : safe('sourceOther'),
      r.form_id ? (l.formName.get(r.form_id) ?? '') : '',
      r.expected_close_date ?? '',
      formatExportTime(r.created_at, tz),
      formatExportTime(r.closed_at, tz),
      r.notes ?? '',
    ]
  })
  return { headers, rows: out }
}

/** Index of the phone column, kept as text in CSV. */
export const DEAL_PHONE_INDEX = DEAL_EXPORT_KEYS.indexOf('phone')

/** `deals-2026-12-13.xlsx` */
export function dealsFileName(format: ExportFormat, now: Date, tz: string): string {
  return `deals-${formatExportTime(now.toISOString(), tz).slice(0, 10) || now.toISOString().slice(0, 10)}.${format}`
}
