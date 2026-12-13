import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeFakeDb, type FakeDb } from '@/lib/meta/testing/fake-db'

const h = vi.hoisted(() => ({ getCurrentAccount: vi.fn(), requireRole: vi.fn() }))
vi.mock('@/lib/auth/account', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/auth/account')>()),
  getCurrentAccount: h.getCurrentAccount,
  requireRole: h.requireRole,
}))
vi.mock('@/lib/db/server', () => ({ serviceDb: () => fake.db }))

import { ForbiddenError } from '@/lib/auth/account'
import { GET, PATCH, PUT } from './route'

const OWN = '11111111-1111-4111-8111-111111111111'
const FOREIGN = '22222222-2222-4222-8222-222222222222'
const P1 = '66666666-6666-4666-8666-666666666661'
const P2 = '66666666-6666-4666-8666-666666666662'
const PB = '66666666-6666-4666-8666-666666666669'
const S1 = '88888888-8888-4888-8888-888888888881'
const S2 = '88888888-8888-4888-8888-888888888882'
const SB = '88888888-8888-4888-8888-888888888889'

let fake: FakeDb
beforeEach(() => {
  fake = makeFakeDb({
    meta_lead_forms: [
      {
        account_id: 'A',
        form_id: '700',
        page_id: '111',
        name: 'Kitchen',
        questions: [{ key: 'full_name', type: 'FULL_NAME' }, { key: 'budget', label: 'Budget?' }],
        field_mapping: { budget: 'ignore' },
      },
      { account_id: 'B', form_id: '800', page_id: '222', name: 'Other', questions: [{ key: 'x' }], field_mapping: {} },
    ],
    custom_fields: [
      { id: OWN, account_id: 'A', field_name: 'Budget' },
      { id: FOREIGN, account_id: 'B', field_name: 'Secret' },
    ],
    pipelines: [
      { id: P1, account_id: 'A', name: 'Sales', created_at: '2026-01-01T00:00:00Z' },
      { id: P2, account_id: 'A', name: 'Meta leads', created_at: '2026-02-01T00:00:00Z' },
      { id: PB, account_id: 'B', name: 'Theirs', created_at: '2026-01-01T00:00:00Z' },
    ],
    pipeline_stages: [
      { id: S2, pipeline_id: P2, name: 'Called', position: 1 },
      { id: S1, pipeline_id: P2, name: 'New', position: 0 },
      { id: SB, pipeline_id: PB, name: 'Theirs', position: 0 },
    ],
    accounts: [
      { id: 'A', lead_phone_country_code: '44' },
      { id: 'B', lead_phone_country_code: '1' },
    ],
  })
  h.getCurrentAccount.mockResolvedValue({ db: fake.db, accountId: 'A', userId: 'u', role: 'viewer' })
  h.requireRole.mockImplementation(async () => ({ db: fake.db, accountId: 'A', userId: `u-${Math.random()}`, role: 'admin' }))
})

const send = (method: 'PUT' | 'PATCH', body: unknown, origin = 'http://app.test') =>
  new Request('http://app.test/api/meta/lead-forms', {
    method,
    headers: { host: 'app.test', origin, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
const put = (body: unknown) => PUT(send('PUT', body))
const patch = (body: unknown, origin?: string) => PATCH(send('PATCH', body, origin))

describe('/api/meta/lead-forms', () => {
  it('lists the caller’s forms with each question’s target', async () => {
    const body = await (await GET()).json()
    expect(body.canManage).toBe(false)
    expect(body.forms).toHaveLength(1)
    expect(body.forms[0].questions).toEqual([
      { key: 'full_name', label: null, type: 'FULL_NAME', target: 'name', isDefault: true },
      { key: 'budget', label: 'Budget?', type: null, target: 'ignore', isDefault: false },
    ])
  })

  it('saves a mapping for admins, keeping only real questions and valid targets', async () => {
    const res = await put({ formId: '700', mapping: { budget: 'custom', full_name: 'email', ghost: 'name', x: 'nope' } })
    expect(await res.json()).toEqual({ ok: true, mapping: { budget: 'custom', full_name: 'email' } })
    expect(h.requireRole).toHaveBeenCalledWith('admin')
  })

  it('cannot touch another workspace’s form, and refuses non-admins', async () => {
    expect((await put({ formId: '800', mapping: { x: 'name' } })).status).toBe(404)
    expect(fake.tables.meta_lead_forms[1].field_mapping).toEqual({})
    h.requireRole.mockRejectedValueOnce(new ForbiddenError())
    expect((await put({ formId: '700', mapping: {} })).status).toBe(403)
    expect((await put({ formId: 'abc', mapping: {} })).status).toBe(400)
  })

  it("offers the workspace's custom fields and its country code", async () => {
    const body = await (await GET()).json()
    expect(body.customFields).toEqual([{ id: OWN, name: 'Budget' }])
    expect(body.countryCode).toBe('44')
  })

  it("keeps custom-field targets only for the workspace's own fields", async () => {
    const res = await put({ formId: '700', mapping: { budget: `field:${OWN}`, full_name: `field:${FOREIGN}` } })
    expect(await res.json()).toEqual({ ok: true, mapping: { budget: `field:${OWN}` } })
  })

  it('saves the default country code for admins only', async () => {
    expect(await (await patch({ countryCode: '+1' })).json()).toEqual({ ok: true, countryCode: '1' })
    expect(fake.tables.accounts.find((a) => a.id === 'A')?.lead_phone_country_code).toBe('1')
    expect(fake.tables.accounts.find((a) => a.id === 'B')?.lead_phone_country_code).toBe('1')
    expect(await (await patch({ countryCode: '' })).json()).toEqual({ ok: true, countryCode: null })
    expect(fake.tables.accounts.find((a) => a.id === 'A')?.lead_phone_country_code).toBeNull()

    for (const countryCode of ['0', '12345', 'abc', 91]) {
      expect((await patch({ countryCode })).status).toBe(400)
    }
    expect((await patch({ countryCode: '91' }, 'https://evil.test')).status).toBe(403)
    h.requireRole.mockRejectedValueOnce(new ForbiddenError())
    expect((await patch({ countryCode: '91' })).status).toBe(403)
    expect(h.requireRole).toHaveBeenCalledWith('admin')
  })

  it("shows each form's deal settings (on by default) and the workspace's pipelines", async () => {
    const body = await (await GET()).json()
    expect(body.forms[0].deal).toEqual({ create: true, pipelineId: null, stageId: null })
    expect(body.pipelines).toEqual([
      { id: P1, name: 'Sales', stages: [] },
      {
        id: P2,
        name: 'Meta leads',
        stages: [
          { id: S1, name: 'New' },
          { id: S2, name: 'Called' },
        ],
      },
    ])
  })

  it('saves where a form sends its deals, without touching the mapping', async () => {
    const res = await put({ formId: '700', deal: { create: true, pipelineId: P2, stageId: S2 } })
    expect(await res.json()).toEqual({ ok: true, deal: { create: true, pipelineId: P2, stageId: S2 } })
    expect(fake.tables.meta_lead_forms[0]).toMatchObject({
      create_deal: true,
      deal_pipeline_id: P2,
      deal_stage_id: S2,
      field_mapping: { budget: 'ignore' },
    })

    await put({ formId: '700', deal: { create: false, pipelineId: null, stageId: null }, mapping: { budget: 'custom' } })
    expect(fake.tables.meta_lead_forms[0]).toMatchObject({
      create_deal: false,
      deal_pipeline_id: null,
      deal_stage_id: null,
      field_mapping: { budget: 'custom' },
    })
  })

  it("refuses another workspace's pipeline, a stage of another pipeline, and bad shapes", async () => {
    for (const deal of [
      { create: true, pipelineId: PB, stageId: null },
      { create: true, pipelineId: P2, stageId: SB },
      { create: true, pipelineId: P1, stageId: S1 },
      { create: true, pipelineId: null, stageId: S1 },
      { create: 'yes', pipelineId: null, stageId: null },
      { create: true, pipelineId: 'nope', stageId: null },
      null,
    ]) {
      expect((await put({ formId: '700', deal })).status).toBe(400)
    }
    expect((await put({ formId: '700' })).status).toBe(400)
    expect(fake.tables.meta_lead_forms[0].deal_pipeline_id).toBeUndefined()
  })
})
