import { describe, expect, it } from 'vitest'
import type { DbClient } from '@/lib/db/types'
import { makeFakeDb } from '@/lib/meta/testing/fake-db'
import {
  dealStatusForLead,
  dealTarget,
  formDealNotes,
  formDealTitle,
  leadFormTitles,
  leadsWithoutDeal,
  notesHeaderFor,
  leadAnswer,
  MAX_DEAL_NOTES,
  parseAmount,
  renderDealTitle,
} from './form-deal'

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

describe('leadsWithoutDeal', () => {
  it('lists website-form and Meta leads with no deal yet, oldest first, never invalid or manual ones', async () => {
    const { db } = makeFakeDb({
      meta_leads: [
        { id: 'l3', account_id: 'A', source: 'website_form', status: 'new', created_time: '2026-03-01' },
        { id: 'l1', account_id: 'A', source: 'website_form', status: 'new', created_time: '2026-01-01' },
        { id: 'l2', account_id: 'A', source: 'website_form', status: 'new', created_time: '2026-02-01' },
        { id: 'bad', account_id: 'A', source: 'website_form', status: 'invalid', created_time: '2026-01-02' },
        { id: 'meta', account_id: 'A', source: 'webhook', status: 'new', created_time: '2026-01-03' },
        { id: 'typed', account_id: 'A', source: 'manual', status: 'new', created_time: '2026-01-05' },
        { id: 'theirs', account_id: 'B', source: 'website_form', status: 'new', created_time: '2026-01-04' },
      ],
      deals: [
        { id: 'd1', account_id: 'A', lead_id: 'l2' },
        { id: 'd2', account_id: 'A', lead_id: null },
      ],
    })
    const rows = await leadsWithoutDeal(db as unknown as DbClient, 'A', 10)
    expect(rows.map((r) => r.id)).toEqual(['l1', 'meta', 'l3'])
    expect((await leadsWithoutDeal(db as unknown as DbClient, 'A', 1)).map((r) => r.id)).toEqual(['l1'])
  })
})

describe('leadFormTitles / notesHeaderFor', () => {
  it("names each lead's form: the website form's title or the Meta form's name", async () => {
    const { db } = makeFakeDb({
      forms: [
        { id: 'w1', account_id: 'A', title: 'Turf Calculator' },
        { id: 'w2', account_id: 'B', title: 'Not ours' },
      ],
      meta_lead_forms: [
        { account_id: 'A', form_id: '111', name: 'Summer offer' },
        { account_id: 'B', form_id: '222', name: 'Not ours either' },
      ],
    })
    const titles = await leadFormTitles(db as unknown as DbClient, 'A', [
      { id: 'a', source: 'website_form', form_id: null, website_form_id: 'w1' },
      { id: 'b', source: 'webhook', form_id: '111', website_form_id: null },
      { id: 'c', source: 'website_form', form_id: null, website_form_id: 'w2' },
      { id: 'd', source: 'backfill', form_id: '222', website_form_id: null },
      { id: 'e', source: 'reconcile', form_id: null, website_form_id: null },
    ])
    expect(Object.fromEntries(titles)).toEqual({ a: 'Turf Calculator', b: 'Summer offer' })
  })

  it('says where the lead came from in the deal notes', () => {
    expect(notesHeaderFor({ source: 'website_form' }, 'Contact us')).toBe('Website form: Contact us')
    expect(notesHeaderFor({ source: 'webhook' }, 'Summer offer')).toBe('Meta lead form: Summer offer')
    expect(notesHeaderFor({ source: 'backfill' }, null)).toBe('Meta lead form: a Meta lead form')
  })
})

describe('renderDealTitle / parseAmount / leadAnswer', () => {
  const lead = {
    full_name: 'Ravi Kumar',
    phone: '+919876543210',
    email: null,
    answers: [
      { key: 'turf_type', label: 'Turf type', value: 'Premium' },
      { key: 'area_sqft', label: 'area sqft', value: '1200' },
      { key: 'estimate_total', label: 'estimate_total', value: '₹ 96,000' },
    ],
  }

  it('fills {{name}}, {{form}} and {{answers.<key>}} (by key or label)', () => {
    expect(renderDealTitle('{{name}} – {{form}}', lead, 'Turf Calculator', 'Untitled')).toBe('Ravi Kumar – Turf Calculator')
    expect(renderDealTitle('{{ answers.turf_type }} / {{answers.Turf-Type}} / {{answers.area_sqft}}', lead, null, 'U')).toBe(
      'Premium / Premium / 1200',
    )
    expect(renderDealTitle('{{answers.missing}} {{unknown}} {{name}}', lead, null, 'U')).toBe('Ravi Kumar')
  })

  it('falls back to the plain title when the template is empty or comes out blank', () => {
    expect(renderDealTitle('', lead, 'F', 'U')).toBe('Ravi Kumar')
    expect(renderDealTitle('{{answers.nope}}', { ...lead, full_name: null }, 'F', 'U')).toBe('+919876543210')
    expect(renderDealTitle('x'.repeat(300), lead, 'F', 'U')).toHaveLength(200)
  })

  it('reads amounts as people type them', () => {
    expect(parseAmount('₹ 96,000')).toBe(96000)
    expect(parseAmount('1,20,000/-')).toBe(120000)
    expect(parseAmount('96000.505')).toBe(96000.51)
    expect(parseAmount('Rs. 2500 per month')).toBe(2500)
    expect(parseAmount('ask me')).toBeNull()
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('99999999999')).toBeNull()
  })

  it('finds an answer by key, then by label', () => {
    expect(leadAnswer(lead.answers, 'estimate_total')).toBe('₹ 96,000')
    expect(leadAnswer(lead.answers, 'turf type')).toBe('Premium')
    expect(leadAnswer(null, 'x')).toBeNull()
  })
})
