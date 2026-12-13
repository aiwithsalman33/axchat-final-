import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DbClient } from '@/lib/db/types'
import { makeFakeDb, type Row, type Tables } from '@/lib/meta/testing/fake-db'

const h = vi.hoisted(() => ({
  runAutomations: vi.fn(),
  dispatch: vi.fn(),
  addTag: vi.fn(),
  send: vi.fn(),
}))
vi.mock('@/lib/automations/engine', () => ({ runAutomationsForTrigger: h.runAutomations }))
vi.mock('@/lib/webhooks/deliver', () => ({ dispatchWebhookEvent: h.dispatch }))
vi.mock('@/lib/contacts/tag-write', () => ({ addContactTagIfAbsent: h.addTag }))
vi.mock('@/lib/email/mailer', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/email/mailer')>()),
  mailer: () => ({ send: h.send }),
}))

import type { FormSchema } from './schema'
import { formTagName, ingestFormResponse, MAX_INGEST_ATTEMPTS, refreshMergedResponse } from './ingest-response'
import { openFormLeadDeal, type FormLeadForDeal } from './form-deal'
import { defaultSettings } from './schema'
import { contactFromAnswers } from './submission'
import { embedAnswers, embedEntries, entriesFromSnapshot, mergeEntries, type EmbedAnswerOptions } from './website-embed'

let tables: Tables
let db: DbClient
const NOW = new Date('2026-12-08T10:00:00Z')
const FORM = 'form-1'
const OWNER = '11111111-1111-4111-8111-111111111111'
const AGENT = '22222222-2222-4222-8222-222222222222'
const VIEWER = '77777777-7777-4777-8777-777777777777'
const CF = '33333333-3333-4333-8333-333333333333'
const TAG = '44444444-4444-4444-8444-444444444444'
const FOREIGN_TAG = '55555555-5555-4555-8555-555555555555'

const SCHEMA: FormSchema = {
  sections: [
    {
      id: 's1',
      title: '',
      fields: [
        { id: 'name1', type: 'short_text', label: 'Name', maps_to: 'name' },
        { id: 'phone1', type: 'phone', label: 'Phone', maps_to: 'phone' },
        { id: 'email1', type: 'email', label: 'Email', maps_to: 'email' },
        { id: 'city1', type: 'short_text', label: 'City', maps_to: 'city' },
        { id: 'budget', type: 'short_text', label: 'Budget', maps_to: { custom_field_id: CF } },
        {
          id: 'course',
          type: 'dropdown',
          label: 'Course',
          options: [
            { id: 'py', label: 'Python' },
            { id: 'js', label: 'JavaScript' },
          ],
        },
        { id: 'ok', type: 'consent', label: 'WhatsApp me.', whatsapp: true },
      ],
    },
  ],
}

const response = (extra: Row = {}): Row => ({
  id: 'resp-1',
  account_id: 'A',
  form_id: FORM,
  status: 'new',
  ingested_at: null,
  ingest_attempts: 0,
  ingest_error: null,
  answers: { name1: 'Asha', phone1: '+91 98765 43210', email1: 'asha@example.com', city1: 'Chennai', budget: '₹2L', course: 'py', ok: true },
  schema_snapshot: SCHEMA,
  name: 'Asha',
  email: 'asha@example.com',
  phone: '+919876543210',
  phone_raw: null,
  whatsapp_consent: true,
  consent_text: 'WhatsApp me.',
  utm: { utm_source: 'ig' },
  reference: 'AB12CD34',
  submitted_at: '2026-12-08T09:59:00.000Z',
  ...extra,
})

const settings = (extra: Row = {}) => ({ default_tags: [TAG, FOREIGN_TAG], notify: { in_app: true, email: false, member_ids: [] }, ...extra })

beforeEach(() => {
  h.runAutomations.mockReset().mockResolvedValue(undefined)
  h.dispatch.mockReset().mockResolvedValue(undefined)
  h.addTag.mockReset().mockResolvedValue(true)
  h.send.mockReset().mockResolvedValue(undefined)
  const fake = makeFakeDb({
    forms: [{ id: FORM, account_id: 'A', title: 'Course enquiry', settings: settings(), created_by: AGENT }],
    form_responses: [response()],
    accounts: [{ id: 'A', owner_user_id: OWNER }],
    account_members: [
      { account_id: 'A', user_id: OWNER, account_role: 'owner', email: 'owner@acme.test' },
      { account_id: 'A', user_id: AGENT, account_role: 'agent', email: 'agent@acme.test' },
      { account_id: 'A', user_id: VIEWER, account_role: 'viewer', email: 'viewer@acme.test' },
    ],
    contacts: [],
    tags: [
      { id: TAG, account_id: 'A', name: 'vip' },
      { id: FOREIGN_TAG, account_id: 'B', name: 'theirs' },
    ],
    custom_fields: [{ id: CF, account_id: 'A' }],
    contact_custom_values: [],
    meta_leads: [],
    notifications: [],
  })
  tables = fake.tables
  db = fake.db as unknown as DbClient
})

const run = () => ingestFormResponse(db, 'A', 'resp-1', NOW)

describe('ingestFormResponse', () => {
  it('creates the contact and a website_form lead, then marks the response done', async () => {
    const r = await run()
    expect(r).toMatchObject({ status: 'done', leadCreated: true })
    expect(tables.contacts).toEqual([
      expect.objectContaining({ account_id: 'A', user_id: AGENT, phone: '+919876543210', name: 'Asha', email: 'asha@example.com' }),
    ])
    const [lead] = tables.meta_leads
    expect(lead).toMatchObject({
      account_id: 'A',
      source: 'website_form',
      leadgen_id: null,
      website_form_id: FORM,
      form_response_id: 'resp-1',
      created_time: '2026-12-08T09:59:00.000Z',
      full_name: 'Asha',
      phone: '+919876543210',
      city: 'Chennai',
      campaign_name: 'Course enquiry',
      contact_id: tables.contacts[0].id,
      contact_created: true,
      whatsapp_consent: true,
      assigned_to: null,
    })
    expect(lead.answers).toContainEqual({ key: 'course', label: 'Course', value: 'Python' })
    expect(lead.answers).toContainEqual({ key: 'ok', label: 'WhatsApp me.', value: 'Yes' })
    expect(lead.answers).toContainEqual({ key: 'budget', label: 'Budget', value: '₹2L', fieldId: CF })
    expect(tables.form_responses[0]).toMatchObject({
      contact_id: tables.contacts[0].id,
      lead_id: lead.id,
      ingested_at: NOW.toISOString(),
      ingest_attempts: 1,
      ingest_error: null,
    })
  })

  it('tags the contact, fills empty mapped custom fields and keeps foreign tags out', async () => {
    await run()
    const contactId = tables.contacts[0].id
    const names = tables.tags.filter((t) => t.account_id === 'A').map((t) => t.name)
    expect(names).toEqual(expect.arrayContaining(['website-form', 'form: Course enquiry', 'vip']))
    const tagged = h.addTag.mock.calls.map(([, input]) => (input as { tagId: string }).tagId)
    expect(tagged).toContain(TAG)
    expect(tagged).not.toContain(FOREIGN_TAG)
    expect(tables.contact_custom_values).toEqual([expect.objectContaining({ contact_id: contactId, custom_field_id: CF, value: '₹2L' })])
  })

  it('links an existing contact by phone without overwriting it', async () => {
    tables.contacts.push({ id: 'c-1', account_id: 'A', phone: '+91 98765 43210', phone_normalized: '919876543210', name: 'Asha R', email: null })
    const r = await run()
    expect(r).toMatchObject({ status: 'done', contactId: 'c-1' })
    expect(tables.contacts).toHaveLength(1)
    expect(tables.contacts[0]).toMatchObject({ name: 'Asha R', email: 'asha@example.com' })
    expect(tables.meta_leads[0]).toMatchObject({ contact_id: 'c-1', contact_created: false })
    // Not a new contact: only the form's own trigger fires.
    expect(h.runAutomations.mock.calls.map(([i]) => i.triggerType)).toEqual(['form_submitted'])
  })

  it('announces: automations for a new contact, notifications, form.submitted and lead.created', async () => {
    await run()
    expect(h.runAutomations).toHaveBeenCalledWith(
      expect.objectContaining({ triggerType: 'new_contact_created', context: expect.objectContaining({ website_form_id: FORM, form_response_id: 'resp-1' }) }),
    )
    expect(h.runAutomations).toHaveBeenCalledWith({
      accountId: 'A',
      triggerType: 'form_submitted',
      contactId: expect.any(String),
      context: { website_form_id: FORM, form_response_id: 'resp-1', lead_id: tables.meta_leads[0].id },
    })
    expect(tables.notifications.map((n) => n.user_id).sort()).toEqual([OWNER, AGENT])
    expect(tables.notifications[0]).toMatchObject({
      type: 'lead_received',
      title: 'Asha',
      body: 'Website form · Course enquiry',
      form_response_id: 'resp-1',
      lead_id: tables.meta_leads[0].id,
    })
    const events = h.dispatch.mock.calls.map(([, , e]) => e)
    expect(events).toEqual(['form.submitted', 'lead.created'])
    const submitted = h.dispatch.mock.calls[0][3] as Record<string, unknown>
    expect(submitted).toMatchObject({ form_id: FORM, response_id: 'resp-1', reference: 'AB12CD34', utm: { utm_source: 'ig' } })
    expect(h.send).not.toHaveBeenCalled()
  })

  it('without a lead: a form_response notification, no lead.created', async () => {
    tables.forms[0].settings = settings({ create_lead: false })
    const r = await run()
    expect(r).toMatchObject({ status: 'done', leadId: null, leadCreated: false })
    expect(tables.meta_leads).toHaveLength(0)
    expect(tables.notifications[0]).toMatchObject({ type: 'form_response', title: 'Course enquiry — Asha', form_response_id: 'resp-1' })
    expect(h.dispatch.mock.calls.map(([, , e]) => e)).toEqual(['form.submitted'])
  })

  it('notifies only the chosen members (never viewers), by email too when asked', async () => {
    tables.forms[0].settings = settings({ notify: { in_app: true, email: true, member_ids: [AGENT, VIEWER] } })
    await run()
    expect(tables.notifications.map((n) => n.user_id)).toEqual([AGENT])
    expect(h.send).toHaveBeenCalledTimes(1)
    const mail = h.send.mock.calls[0][0] as { to: string; subject: string; text: string }
    expect(mail.to).toBe('agent@acme.test')
    expect(mail.subject).toContain('Course enquiry')
    expect(mail.text).toContain('/forms/responses/resp-1')
    expect(mail.text).not.toContain('Python')
  })

  it('assigns to the form’s chosen teammate while they are still a member', async () => {
    tables.forms[0].settings = settings({ assign_to: '66666666-6666-4666-8666-666666666666' })
    await run()
    expect(tables.meta_leads[0].assigned_to).toBeNull()

    tables.form_responses[0] = response({ id: 'resp-1' })
    tables.meta_leads.length = 0
    tables.account_members.push({ account_id: 'A', user_id: '66666666-6666-4666-8666-666666666666', account_role: 'agent' })
    await run()
    expect(tables.meta_leads[0].assigned_to).toBe('66666666-6666-4666-8666-666666666666')
  })

  it('is idempotent: a second run does nothing', async () => {
    await run()
    h.dispatch.mockClear()
    expect(await run()).toEqual({ status: 'skipped', reason: 'done' })
    expect(tables.meta_leads).toHaveLength(1)
    expect(tables.notifications).toHaveLength(2)
    expect(h.dispatch).not.toHaveBeenCalled()
  })

  it('skips spam, missing responses, ones that gave up and ones another run claimed', async () => {
    tables.form_responses[0].status = 'spam'
    expect(await run()).toEqual({ status: 'skipped', reason: 'spam' })
    tables.form_responses[0].status = 'new'
    tables.form_responses[0].ingest_attempts = MAX_INGEST_ATTEMPTS
    expect(await run()).toEqual({ status: 'skipped', reason: 'gave_up' })
    expect(await ingestFormResponse(db, 'B', 'resp-1', NOW)).toEqual({ status: 'skipped', reason: 'missing' })

    // Another run bumps the counter between our read and our claim.
    tables.form_responses[0].ingest_attempts = 0
    const realFrom = db.from.bind(db)
    let reads = 0
    db.from = ((t: string) => {
      const b = realFrom(t as never) as unknown as { select: (...a: unknown[]) => unknown }
      // (A new object: the fake hands out its rows by reference.)
      if (t === 'form_responses' && reads++ === 1) tables.form_responses[0] = { ...tables.form_responses[0], ingest_attempts: 1 }
      return b
    }) as unknown as typeof db.from
    expect(await run()).toEqual({ status: 'skipped', reason: 'claimed' })
    expect(tables.meta_leads).toHaveLength(0)
  })

  it('refreshes the existing lead when the response is ingested again (replaced answers)', async () => {
    tables.meta_leads.push({ id: 'lead-old', account_id: 'A', form_response_id: 'resp-1', full_name: 'Old', source: 'website_form' })
    const realFrom = db.from.bind(db)
    db.from = ((t: string) => {
      const b = realFrom(t as never) as unknown as Record<string, unknown>
      if (t !== 'meta_leads') return b
      const insert = b.insert as (r: Row) => unknown
      b.insert = (r: Row) =>
        tables.meta_leads.some((l) => l.form_response_id === r.form_response_id)
          ? { select: () => ({ single: async () => ({ data: null, error: { code: '23505', message: 'duplicate' } }) }) }
          : insert(r)
      return b
    }) as unknown as typeof db.from
    const r = await run()
    expect(r).toMatchObject({ status: 'done', leadId: 'lead-old', leadCreated: false })
    expect(tables.meta_leads).toHaveLength(1)
    expect(tables.meta_leads[0]).toMatchObject({ full_name: 'Asha' })
    expect(h.dispatch.mock.calls.map(([, , e]) => e)).toEqual(['form.submitted'])
    expect(tables.notifications[0].type).toBe('form_response')
  })

  it('records a failure for the cron to retry', async () => {
    tables.forms.length = 0
    expect(await run()).toEqual({ status: 'failed', error: 'form_missing' })
    expect(tables.form_responses[0]).toMatchObject({ ingested_at: null, ingest_attempts: 1, ingest_error: 'form_missing' })
  })
})

describe('ingestFormResponse → Deals', () => {
  const P1 = '66666666-6666-4666-8666-666666666661'
  const P2 = '66666666-6666-4666-8666-666666666662'
  const S1 = '88888888-8888-4888-8888-888888888881'
  const S2 = '88888888-8888-4888-8888-888888888882'
  const S3 = '88888888-8888-4888-8888-888888888883'

  beforeEach(() => {
    tables.accounts[0].default_currency = 'INR'
    tables.pipelines = [
      { id: P1, account_id: 'A', created_at: '2026-01-01T00:00:00Z' },
      { id: P2, account_id: 'A', created_at: '2026-02-01T00:00:00Z' },
    ]
    tables.pipeline_stages = [
      { id: S2, pipeline_id: P1, position: 1 },
      { id: S1, pipeline_id: P1, position: 0 },
      { id: S3, pipeline_id: P2, position: 0 },
    ]
    tables.profiles = [{ id: 'profile-agent', user_id: AGENT, account_id: 'A' }]
    tables.deals = []
  })

  it('opens a deal for the lead in the first pipeline and stage, with the answers as notes', async () => {
    await run()
    const [lead] = tables.meta_leads
    expect(tables.deals).toHaveLength(1)
    expect(tables.deals[0]).toMatchObject({
      account_id: 'A',
      user_id: AGENT,
      pipeline_id: P1,
      stage_id: S1,
      contact_id: tables.contacts[0].id,
      lead_id: lead.id,
      form_id: FORM,
      title: 'Asha',
      value: 0,
      currency: 'INR',
      status: 'open',
      assigned_to: null,
    })
    expect(tables.deals[0].notes).toContain('Website form: Course enquiry')
    expect(tables.deals[0].notes).toContain('Course: Python')
  })

  it("uses the form's pipeline and stage, and the lead's assignee", async () => {
    tables.forms[0].settings = settings({ deal_pipeline_id: P2, deal_stage_id: S3, assign_to: AGENT })
    await run()
    expect(tables.deals[0]).toMatchObject({ pipeline_id: P2, stage_id: S3, assigned_to: 'profile-agent' })
  })

  it('never opens a second deal for the same lead', async () => {
    await run()
    const lead = tables.meta_leads[0] as unknown as FormLeadForDeal
    const again = await openFormLeadDeal(db, 'A', lead, {
      target: { pipelineId: P2, stageId: S3 },
      userId: OWNER,
      currency: 'INR',
      formTitle: 'Course enquiry',
      profileIds: new Map(),
    })
    expect(again).toEqual({ status: 'exists' })
    expect(tables.deals).toHaveLength(1)
  })

  it('opens none when the form says so, or without a pipeline', async () => {
    tables.forms[0].settings = settings({ create_deal: false })
    await run()
    expect(tables.deals).toHaveLength(0)

    tables.forms[0].settings = settings()
    tables.pipelines = []
    tables.form_responses[0].ingested_at = null
    tables.meta_leads = []
    const r = await run()
    expect(r).toMatchObject({ status: 'done', leadCreated: true })
    expect(tables.deals).toHaveLength(0)
  })
})

describe('formTagName', () => {
  it('fits the tag length limit', () => {
    expect(formTagName('Contact us')).toBe('form: Contact us')
    expect(formTagName('x'.repeat(80))).toHaveLength(50)
  })
})

describe('ingestFormResponse ← website embed', () => {
  const P1 = '66666666-6666-4666-8666-666666666661'
  const S1 = '88888888-8888-4888-8888-888888888881'

  /** A response exactly as the embed endpoint stores it. */
  function embedResponse(fields: [string, string][], extra: Row = {}, opts: EmbedAnswerOptions = {}): Row {
    const { schema, answers } = embedAnswers(embedEntries({ fields, hints: {} }), opts)
    const contact = contactFromAnswers(schema, defaultSettings(), answers, '91')
    return response({
      answers,
      schema_snapshot: schema,
      name: contact.name,
      email: contact.email,
      phone: contact.phone,
      phone_raw: contact.phoneRaw,
      whatsapp_consent: null,
      consent_text: null,
      origin: 'embed',
      external_id: 'sub_abcdefgh',
      ...extra,
    })
  }

  beforeEach(() => {
    tables.forms[0].title = 'Quote calculator'
    tables.forms[0].settings = settings({
      deal_title_template: '{{name}} – {{answers.turf_type}} turf, {{answers.area_sqft}} sq ft',
      deal_value_field: 'estimate_total',
    })
    tables.accounts[0].default_currency = 'INR'
    tables.pipelines = [{ id: P1, account_id: 'A', created_at: '2026-01-01T00:00:00Z' }]
    tables.pipeline_stages = [{ id: S1, pipeline_id: P1, position: 0 }]
    tables.profiles = []
    tables.deals = []
  })

  it('makes the lead, the contact (tagged with the form), and the deal from the template and value field', async () => {
    tables.form_responses = [
      embedResponse([
        ['name', 'Ravi Kumar'],
        ['phone', '98765 43210'],
        ['area_sqft', '1200'],
        ['turf_type', 'Premium'],
        ['estimate_total', '₹ 96,000'],
      ]),
    ]
    const r = await run()
    expect(r).toMatchObject({ status: 'done', leadCreated: true })

    expect(tables.contacts).toEqual([expect.objectContaining({ phone: '+919876543210', name: 'Ravi Kumar' })])
    const names = tables.tags.filter((t) => t.account_id === 'A').map((t) => t.name)
    expect(names).toEqual(expect.arrayContaining(['website-form', 'form: Quote calculator', 'vip']))

    const [lead] = tables.meta_leads
    expect(lead).toMatchObject({ source: 'website_form', full_name: 'Ravi Kumar', phone: '+919876543210', contact_id: tables.contacts[0].id })
    // Every field the site sent, labelled with its own key.
    expect(lead.answers).toEqual(
      expect.arrayContaining([
        { key: 'area_sqft', label: 'area_sqft', value: '1200' },
        { key: 'turf_type', label: 'turf_type', value: 'Premium' },
        { key: 'estimate_total', label: 'estimate_total', value: '₹ 96,000' },
      ]),
    )

    expect(tables.deals).toEqual([
      expect.objectContaining({
        lead_id: lead.id,
        contact_id: tables.contacts[0].id,
        title: 'Ravi Kumar – Premium turf, 1200 sq ft',
        value: 96000,
        currency: 'INR',
        pipeline_id: P1,
        stage_id: S1,
      }),
    ])
    expect(tables.deals[0].notes).toContain('estimate_total: ₹ 96,000')

    // Webhooks carry the other details too.
    const formSubmitted = h.dispatch.mock.calls.find(([, , event]) => event === 'form.submitted')!
    expect((formSubmitted[3] as { answers: unknown[] }).answers).toEqual(
      expect.arrayContaining([{ key: 'turf_type', label: 'turf_type', value: 'Premium' }]),
    )
  })

  it('no phone: still a lead and a deal, linked to the contact with the same email, none created', async () => {
    tables.contacts = [{ id: 'c-existing', account_id: 'A', phone: '+919999999999', email: 'asha@example.com', name: 'Asha' }]
    tables.forms[0].settings = settings()
    tables.form_responses = [
      embedResponse([
        ['name', 'Asha'],
        ['email', 'Asha@Example.com'],
        ['message', 'Call me after 6'],
      ]),
    ]
    const r = await run()
    expect(r).toMatchObject({ status: 'done', leadCreated: true, contactId: 'c-existing' })
    expect(tables.contacts).toHaveLength(1)
    expect(tables.meta_leads[0]).toMatchObject({ phone: null, email: 'asha@example.com', contact_id: 'c-existing' })
    expect(tables.deals).toEqual([expect.objectContaining({ contact_id: 'c-existing', title: 'Asha', value: 0 })])
  })

  it('no phone and no matching contact: a lead and a deal without a contact', async () => {
    tables.forms[0].settings = settings()
    tables.form_responses = [embedResponse([['email', 'new@example.com']])]
    const r = await run()
    expect(r).toMatchObject({ status: 'done', leadCreated: true, contactId: null })
    expect(tables.contacts).toHaveLength(0)
    expect(tables.meta_leads[0]).toMatchObject({ phone: null, email: 'new@example.com', contact_id: null })
    expect(tables.deals).toEqual([expect.objectContaining({ contact_id: null, title: 'new@example.com' })])
  })
  it('a test submission makes a lead marked as a test', async () => {
    tables.forms[0].settings = settings()
    tables.form_responses = [embedResponse([['name', 'Test lead (CRM test)'], ['email', 'test@example.com']], { is_test: true })]
    await run()
    expect(tables.meta_leads[0]).toMatchObject({ is_test: true, contact_id: null })
    expect(tables.contacts).toHaveLength(0)
  })

  it('fields mapped to Notes become a note on the contact', async () => {
    tables.forms[0].settings = settings()
    tables.contact_notes = []
    tables.form_responses = [
      embedResponse(
        [
          ['name', 'Ravi'],
          ['phone', '98765 43210'],
          ['comments', 'Call after 6pm'],
        ],
        {},
        { mapping: { comments: 'notes' } },
      ),
    ]
    await run()
    expect(tables.contact_notes).toEqual([
      expect.objectContaining({ account_id: 'A', contact_id: tables.contacts[0].id, note_text: 'comments: Call after 6pm' }),
    ])
  })

  it('a later step of the same submission fills the contact and the deal value, without announcing again', async () => {
    tables.form_responses = [
      embedResponse([
        ['name', 'Ravi Kumar'],
        ['turf_type', 'Premium'],
      ]),
    ]
    await run()
    expect(tables.contacts).toHaveLength(0)
    expect(tables.deals).toEqual([expect.objectContaining({ contact_id: null, value: 0 })])
    const announced = h.runAutomations.mock.calls.length

    // The calculator's last step: what embed-submit stores on a merge.
    const stored = tables.form_responses[0]
    const prev = embedAnswers(entriesFromSnapshot(stored.schema_snapshot as FormSchema, stored.answers as Record<string, string>))
    const merged = embedAnswers(
      mergeEntries(
        entriesFromSnapshot(prev.schema, prev.answers),
        embedEntries({ fields: [['phone', '98765 43210'], ['area_sqft', '1200'], ['estimate_total', '96000']], hints: {} }),
      ),
    )
    const contact = contactFromAnswers(merged.schema, defaultSettings(), merged.answers, '91')
    Object.assign(stored, { answers: merged.answers, schema_snapshot: merged.schema, phone: contact.phone, name: contact.name })

    const r = await refreshMergedResponse(db, 'A', 'resp-1')
    expect(r).toMatchObject({ status: 'refreshed' })
    expect(tables.contacts).toEqual([expect.objectContaining({ phone: '+919876543210', name: 'Ravi Kumar' })])
    const contactId = tables.contacts[0].id
    expect(tables.meta_leads).toHaveLength(1)
    expect(tables.meta_leads[0]).toMatchObject({ phone: '+919876543210', contact_id: contactId })
    expect(tables.meta_leads[0].answers).toEqual(expect.arrayContaining([{ key: 'estimate_total', label: 'estimate_total', value: '96000' }]))
    expect(tables.deals).toEqual([expect.objectContaining({ contact_id: contactId, value: 96000 })])
    expect(tables.form_responses[0].contact_id).toBe(contactId)
    expect(h.runAutomations.mock.calls.length).toBe(announced)
  })

  it('a merge before the first ingest just ingests', async () => {
    tables.form_responses = [embedResponse([['name', 'Ravi'], ['phone', '98765 43210']])]
    const r = await refreshMergedResponse(db, 'A', 'resp-1')
    expect(r).toMatchObject({ status: 'ingested', result: { status: 'done', leadCreated: true } })
  })
})
