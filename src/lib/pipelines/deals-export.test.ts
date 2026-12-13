import { describe, expect, it } from 'vitest'
import { makeFakeDb } from '@/lib/meta/testing/fake-db'
import {
  applyDealFilters,
  buildDealExport,
  DEAL_EXPORT_KEYS,
  dealsFileName,
  parseDealsExportQuery,
  type DealsExportQuery,
  type ExportDealRow,
} from './deals-export'

const P = '66666666-6666-4666-8666-666666666661'
const S = '88888888-8888-4888-8888-888888888881'
const F = '99999999-9999-4999-8999-999999999991'
const M = '77777777-7777-4777-8777-777777777771'

const parse = (qs: string, me?: string) => parseDealsExportQuery(new URLSearchParams(qs), { meProfileId: me })

describe('parseDealsExportQuery', () => {
  it('reads every filter', () => {
    expect(parse(`pipeline=${P}&stage=${S}&status=won&source=form&form=${F}&assigned=${M}&from=2026-01-01&to=2026-01-31&q=Asha`)).toEqual({
      pipelineId: P,
      stageId: S,
      status: 'won',
      source: 'form',
      formId: F,
      assignee: M,
      from: '2026-01-01',
      to: '2026-01-31',
      q: 'Asha',
    })
  })

  it('defaults to everything', () => {
    expect(parse('')).toEqual({
      pipelineId: null,
      stageId: null,
      status: null,
      source: null,
      formId: null,
      assignee: null,
      from: null,
      to: null,
      q: null,
    })
  })

  it('reads each source', () => {
    for (const source of ['form', 'meta', 'other']) expect(parse(`source=${source}`)?.source).toBe(source)
  })

  it('resolves "me" and "none"', () => {
    expect(parse('assigned=me', M)?.assignee).toBe(M)
    expect(parse('assigned=me')).toBeNull()
    expect(parse('assigned=none')?.assignee).toBe('none')
  })

  it('refuses malformed values', () => {
    for (const qs of ['pipeline=x', 'stage=1', 'status=closed', 'source=facebook', 'form=abc', 'assigned=bob', 'from=2026-13-01', 'from=2026-02-01&to=2026-01-01']) {
      expect(parse(qs)).toBeNull()
    }
  })

  it('keeps the search safe for a PostgREST filter', () => {
    expect(parse('q=a,b(c)*d')?.q).toBe('a b c d')
  })
})

describe('buildDealExport', () => {
  const row = (extra: Partial<ExportDealRow> = {}): ExportDealRow => ({
    id: 'd1',
    title: 'Asha',
    value: '1500.50',
    currency: 'INR',
    status: 'open',
    notes: 'Website form: Demo',
    expected_close_date: '2026-12-31',
    created_at: '2026-12-08T09:59:00Z',
    closed_at: null,
    pipeline_id: P,
    stage_id: S,
    assigned_to: M,
    contact_id: 'c1',
    lead_id: 'l1',
    form_id: F,
    contact: { name: 'Asha R', phone: '+919876543210', email: 'a@x.test', company: null },
    ...extra,
  })
  const lookups = {
    pipelineName: new Map([[P, 'Sales']]),
    stageName: new Map([[S, 'New lead']]),
    memberName: new Map([[M, 'Ravi']]),
    formName: new Map([[F, 'Course enquiry']]),
  }

  it('one row per deal, in column order, times in the time zone', () => {
    const t = (k: string) => k
    const out = buildDealExport([row(), row({ id: 'd2', lead_id: null, form_id: null, contact: null, assigned_to: null, status: 'won' })], lookups, t, 'Asia/Kolkata')
    expect(out.headers).toEqual(DEAL_EXPORT_KEYS.map((k) => `columns.${k}`))
    expect(out.rows[0]).toEqual([
      'Asha',
      'Sales',
      'New lead',
      'status.open',
      1500.5,
      'INR',
      'Asha R',
      '+919876543210',
      'a@x.test',
      '',
      'Ravi',
      'sourceForm',
      'Course enquiry',
      '2026-12-31',
      '2026-12-08 15:29',
      '',
      'Website form: Demo',
    ])
    expect(out.rows[1][3]).toBe('status.won')
    expect(out.rows[1][11]).toBe('sourceOther')
    const meta = buildDealExport([row({ lead_source: 'meta', form_id: null }), row({ lead_source: 'manual', form_id: null })], lookups, t, 'UTC')
    expect(meta.rows.map((r) => r[11])).toEqual(['sourceMeta', 'sourceOther'])
    expect(out.rows[1][6]).toBe('')
  })

  it('names the file by day', () => {
    expect(dealsFileName('xlsx', new Date('2026-12-13T20:00:00Z'), 'Asia/Kolkata')).toBe('deals-2026-12-14.xlsx')
  })
})

describe('applyDealFilters: source', () => {
  const { db } = makeFakeDb({
    deals: [
      { id: 'web', account_id: 'A', lead_source: 'website_form', form_id: F, created_at: '2026-01-01' },
      { id: 'meta', account_id: 'A', lead_source: 'meta', form_id: null, created_at: '2026-01-02' },
      { id: 'manual', account_id: 'A', lead_source: 'manual', form_id: null, created_at: '2026-01-03' },
      { id: 'hand', account_id: 'A', lead_source: null, form_id: null, created_at: '2026-01-04' },
      { id: 'theirs', account_id: 'B', lead_source: 'meta', form_id: null, created_at: '2026-01-05' },
    ],
  })
  const base = parse('') as DealsExportQuery
  const ids = async (source: DealsExportQuery['source']) => {
    const { data } = await applyDealFilters(db.from('deals').select('id'), 'A', { ...base, source })
    return (data as { id: string }[]).map((d) => d.id)
  }

  it('splits website forms, Meta leads and the rest', async () => {
    expect(await ids('form')).toEqual(['web'])
    expect(await ids('meta')).toEqual(['meta'])
    expect(await ids('other')).toEqual(['hand', 'manual'])
    expect(await ids(null)).toEqual(['hand', 'manual', 'meta', 'web'])
  })
})
