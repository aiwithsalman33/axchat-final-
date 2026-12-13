import { describe, expect, it } from 'vitest'
import type { DbClient } from '@/lib/db/types'
import { makeFakeDb } from '@/lib/meta/testing/fake-db'
import { dealStatusForLead, dealTarget, formDealNotes, formDealTitle, formLeadsWithoutDeal, MAX_DEAL_NOTES } from './form-deal'

const P1 = '66666666-6666-4666-8666-666666666661'
const P2 = '66666666-6666-4666-8666-666666666662'
const S1 = '88888888-8888-4888-8888-888888888881'
const S2 = '88888888-8888-4888-8888-888888888882'

describe('form deal text', () => {
  it('titles by name, then phone, then email', () => {
    expect(formDealTitle({ full_name: ' Asha ', phone: '+91', email: 'a@x' }, 'Lead')).toBe('Asha')
    expect(formDealTitle({ full_name: null, phone: '+919876543210', email: 'a@x' }, 'Lead')).toBe('+919876543210')
    expect(formDealTitle({ full_name: '', phone: null, email: 'a@x' }, 'Lead')).toBe('a@x')
    expect(formDealTitle({ full_name: null, phone: null, email: null }, 'Lead')).toBe('Lead')
  })

  it('lists the answers under a header, skipping blanks, capped', () => {
    expect(
      formDealNotes('Website form: Demo', [
        { key: 'a', label: 'Course', value: 'Python' },
        { key: 'b', label: '', value: 'x' },
        { key: 'c', label: 'Empty', value: ' ' },
      ]),
    ).toBe('Website form: Demo\nCourse: Python\nb: x')
    const long = formDealNotes('H', [{ key: 'a', label: 'A', value: 'y'.repeat(5000) }])
    expect(long).toHaveLength(MAX_DEAL_NOTES)
    expect(long.endsWith('…')).toBe(true)
  })

  it('opens won and lost leads as closed deals', () => {
    expect(dealStatusForLead('won')).toBe('won')
    expect(dealStatusForLead('lost')).toBe('lost')
    expect(dealStatusForLead('qualified')).toBe('open')
  })
})

describe('dealTarget', () => {
  const db = () =>
    makeFakeDb({
      pipelines: [
        { id: P2, account_id: 'A', created_at: '2026-02-01' },
        { id: P1, account_id: 'A', created_at: '2026-01-01' },
        { id: 'other', account_id: 'B', created_at: '2025-01-01' },
      ],
      pipeline_stages: [
        { id: S2, pipeline_id: P1, position: 1 },
        { id: S1, pipeline_id: P1, position: 0 },
        { id: 'p2s', pipeline_id: P2, position: 0 },
      ],
    }).db as unknown as DbClient

  it("falls back to the workspace's oldest pipeline and its first stage", async () => {
    expect(await dealTarget(db(), 'A')).toEqual({ pipelineId: P1, stageId: S1 })
    expect(await dealTarget(db(), 'A', { pipelineId: 'other' })).toEqual({ pipelineId: P1, stageId: S1 })
  })

  it('keeps a chosen stage only when it is in the pipeline', async () => {
    expect(await dealTarget(db(), 'A', { pipelineId: P1, stageId: S2 })).toEqual({ pipelineId: P1, stageId: S2 })
    expect(await dealTarget(db(), 'A', { pipelineId: P2, stageId: S2 })).toEqual({ pipelineId: P2, stageId: 'p2s' })
  })

  it('is null without a pipeline', async () => {
    expect(await dealTarget(makeFakeDb({ pipelines: [] }).db as unknown as DbClient, 'A')).toBeNull()
  })
})

describe('formLeadsWithoutDeal', () => {
  it('lists website-form leads with no deal yet, oldest first, never invalid ones', async () => {
    const { db } = makeFakeDb({
      meta_leads: [
        { id: 'l3', account_id: 'A', source: 'website_form', status: 'new', created_time: '2026-03-01' },
        { id: 'l1', account_id: 'A', source: 'website_form', status: 'new', created_time: '2026-01-01' },
        { id: 'l2', account_id: 'A', source: 'website_form', status: 'new', created_time: '2026-02-01' },
        { id: 'bad', account_id: 'A', source: 'website_form', status: 'invalid', created_time: '2026-01-02' },
        { id: 'meta', account_id: 'A', source: 'webhook', status: 'new', created_time: '2026-01-03' },
        { id: 'theirs', account_id: 'B', source: 'website_form', status: 'new', created_time: '2026-01-04' },
      ],
      deals: [
        { id: 'd1', account_id: 'A', lead_id: 'l2' },
        { id: 'd2', account_id: 'A', lead_id: null },
      ],
    })
    const rows = await formLeadsWithoutDeal(db as unknown as DbClient, 'A', 10)
    expect(rows.map((r) => r.id)).toEqual(['l1', 'l3'])
    expect((await formLeadsWithoutDeal(db as unknown as DbClient, 'A', 1)).map((r) => r.id)).toEqual(['l1'])
  })
})
