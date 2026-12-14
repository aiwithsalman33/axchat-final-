import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeFakeDb, type FakeDb } from '@/lib/meta/testing/fake-db'

const h = vi.hoisted(() => ({
  getCurrentAccount: vi.fn(),
  requireRole: vi.fn(),
  ingest: vi.fn(async () => ({ status: 'done' })),
  afterTasks: [] as (() => Promise<void>)[],
}))
vi.mock('@/lib/auth/account', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/auth/account')>()),
  getCurrentAccount: h.getCurrentAccount,
  requireRole: h.requireRole,
}))
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: (fn: () => Promise<void>) => {
    h.afterTasks.push(fn)
  },
}))
vi.mock('@/lib/forms/ingest-response', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/forms/ingest-response')>()),
  ingestFormResponse: h.ingest,
}))
vi.mock('@/lib/db/server', () => ({ serviceDb: () => fake.db }))

import { ForbiddenError } from '@/lib/auth/account'
import { __resetRateLimitForTests } from '@/lib/rate-limit'
import { embedBaseSchema } from '@/lib/forms/website-embed'
import { GET as embedGet, POST as embedPost } from './route'
import { POST as rotatePost } from '../rotate/route'
import { POST as retryPost } from '../retry/route'
import { POST as secretPost } from '../webhook-secret/route'
import { GET as optionsGet } from '../../options/route'
import { hashWebhookSecret } from '@/lib/forms/webhook'

let fake: FakeDb
const FORM = '11111111-1111-4111-8111-111111111111'
const OTHER_FORM = '33333333-3333-4333-8333-333333333333'
const HOSTED = '22222222-2222-4222-8222-222222222222'
const ADMIN = '44444444-4444-4444-8444-444444444444'
const PUB = 'EmBeDfOrM1234567'

const formRow = (extra: Record<string, unknown> = {}) => ({
  id: FORM,
  account_id: 'A',
  public_id: PUB,
  kind: 'embed',
  title: 'Contact us',
  description: null,
  status: 'published',
  version: 1,
  schema: embedBaseSchema(),
  published_schema: embedBaseSchema(),
  settings: { require_captcha: false, allowed_origins: ['https://www.example-site.com'], embed_preset: 'contact' },
  theme: {},
  response_count: 0,
  deleted_at: null,
  embed_last_seen_at: '2026-12-10T10:00:00.000Z',
  embed_last_seen_origin: 'https://www.example-site.com',
  ...extra,
})

const response = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  account_id: 'A',
  form_id: FORM,
  origin: 'embed',
  status: 'new',
  is_test: false,
  submitted_at: '2026-12-10T10:00:00.000Z',
  page_url: 'https://www.example-site.com/contact',
  spam_reason: null,
  reference: `R-${id.slice(0, 4)}`,
  ingested_at: '2026-12-10T10:00:01.000Z',
  ingest_error: null,
  ingest_attempts: 0,
  schema_snapshot: null,
  ...extra,
})

let role = 'admin'
beforeEach(() => {
  role = 'admin'
  __resetRateLimitForTests()
  h.afterTasks.length = 0
  h.ingest.mockClear()
  fake = makeFakeDb({
    forms: [
      formRow(),
      formRow({ id: HOSTED, public_id: 'HoStEdFoRm123456', kind: 'hosted' }),
      formRow({ id: OTHER_FORM, public_id: 'OtHeRfOrM1234567', account_id: 'B' }),
    ],
    accounts: [{ id: 'A', name: 'Acme', lead_phone_country_code: '1' }],
    form_responses: [
      response('aaaa0000-0000-4000-8000-000000000001', { ingested_at: null, ingest_error: 'contact insert failed', ingest_attempts: 5 }),
      response('aaaa0000-0000-4000-8000-000000000002'),
      response('bbbb0000-0000-4000-8000-000000000001', { account_id: 'B', form_id: OTHER_FORM, ingested_at: null, ingest_error: 'x' }),
    ],
    form_audit_events: [],
    form_rejections: [
      { id: 'r1', account_id: 'A', form_id: FORM, at: '2026-12-11T10:00:00.000Z', method: 'script', reason: 'origin_not_allowed', origin: 'https://example-site.com', ip_hash: 'f'.repeat(64) },
      { id: 'r2', account_id: 'B', form_id: OTHER_FORM, at: '2026-12-11T10:00:00.000Z', method: 'webhook', reason: 'bad_secret', origin: null, ip_hash: 'e'.repeat(64) },
    ],
    form_webhook_secrets: [],
    custom_fields: [{ id: 'cf1', account_id: 'A', field_name: 'Budget' }],
    tags: [],
    account_members: [{ account_id: 'A', user_id: ADMIN, full_name: 'Asha', account_role: 'admin' }],
    pipelines: [],
  })
  const ctx = async (min?: string) => {
    const rank = { viewer: 0, agent: 1, admin: 2, owner: 3 } as Record<string, number>
    if (min && rank[role] < rank[min]) throw new ForbiddenError()
    return { db: fake.db, accountId: 'A', userId: ADMIN, role }
  }
  h.getCurrentAccount.mockImplementation(() => ctx())
  h.requireRole.mockImplementation((min: string) => ctx(min))
})

const params = (id: string) => ({ params: Promise.resolve({ id }) })
const post = (path: string, body?: unknown) =>
  new Request(`http://app.test${path}`, {
    method: 'POST',
    headers: { host: 'app.test', origin: 'http://app.test', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

describe('GET /api/forms/:id/embed', () => {
  it('reports detection, failures, quota and (for admins) the audit log', async () => {
    fake.tables.form_audit_events.push({ id: 'e1', account_id: 'A', form_id: FORM, actor_id: ADMIN, action: 'create', details: {}, created_at: '2026-12-09T10:00:00.000Z' })
    const body = await (await embedGet(new Request('http://app.test'), params(FORM))).json()
    expect(body.detected).toEqual({ at: '2026-12-10T10:00:00.000Z', origin: 'https://www.example-site.com' })
    expect(body.failures).toEqual([expect.objectContaining({ id: 'aaaa0000-0000-4000-8000-000000000001', gaveUp: true })])
    expect(body.quota).toEqual({ used: 2, limit: 10000 })
    expect(body.events).toHaveLength(1)
  })

  it('agents see the status but not the audit log; another workspace’s form is a 404', async () => {
    fake.tables.form_audit_events.push({ id: 'e1', account_id: 'A', form_id: FORM, actor_id: ADMIN, action: 'create', details: {}, created_at: '2026-12-09T10:00:00.000Z' })
    role = 'agent'
    const body = await (await embedGet(new Request('http://app.test'), params(FORM))).json()
    expect(body.events).toEqual([])
    expect((await embedGet(new Request('http://app.test'), params(OTHER_FORM))).status).toBe(404)
  })
})

describe('POST /api/forms/:id/embed (test submission)', () => {
  it('stores a clearly marked test without a phone, and only admins may send one', async () => {
    const res = await embedPost(post(`/api/forms/${FORM}/embed`), params(FORM))
    expect(res.status).toBe(201)
    const stored = fake.tables.form_responses.at(-1)!
    expect(stored).toMatchObject({ is_test: true, name: 'Test lead (CRM test)', email: 'test@example.com', phone: null })
    expect(JSON.stringify(stored.answers)).not.toMatch(/\+?\d{7,}/)
    role = 'agent'
    expect((await embedPost(post(`/api/forms/${FORM}/embed`), params(FORM))).status).toBe(403)
  })

  it('a paused form refuses a test', async () => {
    fake.tables.forms[0].status = 'closed'
    expect((await embedPost(post(`/api/forms/${FORM}/embed`), params(FORM))).status).toBe(409)
  })

  it('a webhook test is stored as a webhook submission', async () => {
    const res = await embedPost(post(`/api/forms/${FORM}/embed`, { method: 'webhook' }), params(FORM))
    expect(res.status).toBe(201)
    expect(fake.tables.form_responses.at(-1)).toMatchObject({ is_test: true, origin: 'webhook' })
  })
})

describe('blocked requests and the webhook secret', () => {
  it('admins see this form’s blocked requests and whether a secret exists; agents see neither', async () => {
    fake.tables.forms[0].embed_last_rejected_at = '2026-12-11T10:00:00.000Z'
    fake.tables.forms[0].embed_last_rejected_reason = 'origin_not_allowed'
    let body = await (await embedGet(new Request('http://app.test'), params(FORM))).json()
    expect(body.rejections).toEqual([expect.objectContaining({ reason: 'origin_not_allowed', origin: 'https://example-site.com' })])
    expect(JSON.stringify(body.rejections)).not.toContain('ip_hash')
    expect(body.lastRejected).toEqual({ at: '2026-12-11T10:00:00.000Z', reason: 'origin_not_allowed' })
    expect(body.webhook).toEqual({ hasSecret: false, createdAt: null })
    role = 'agent'
    body = await (await embedGet(new Request('http://app.test'), params(FORM))).json()
    expect(body.rejections).toEqual([])
    expect(body.webhook).toBeNull()
  })

  it('makes a secret, shows it once, stores only its hash, and logs it', async () => {
    const res = await secretPost(post(`/api/forms/${FORM}/webhook-secret`), params(FORM))
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    const { secret } = await res.json()
    expect(secret).toMatch(/^whsec_/)
    expect(fake.tables.form_webhook_secrets).toEqual([expect.objectContaining({ form_id: FORM, account_id: 'A', secret_hash: hashWebhookSecret(secret) })])
    expect(JSON.stringify(fake.tables.form_webhook_secrets)).not.toContain(secret)
    expect(fake.tables.form_audit_events).toEqual([expect.objectContaining({ action: 'rotate', details: { target: 'secret' } })])

    const again = await (await secretPost(post(`/api/forms/${FORM}/webhook-secret`), params(FORM))).json()
    expect(again.secret).not.toBe(secret)
    expect(fake.tables.form_webhook_secrets).toHaveLength(1)
    expect(fake.tables.form_webhook_secrets[0].secret_hash).toBe(hashWebhookSecret(again.secret))

    const body = await (await embedGet(new Request('http://app.test'), params(FORM))).json()
    expect(body.webhook).toMatchObject({ hasSecret: true })
    expect(JSON.stringify(body)).not.toContain(again.secret)
  })

  it('admins only; website forms only; never another workspace’s form', async () => {
    expect((await secretPost(post(`/api/forms/${OTHER_FORM}/webhook-secret`), params(OTHER_FORM))).status).toBe(404)
    expect((await secretPost(post(`/api/forms/${HOSTED}/webhook-secret`), params(HOSTED))).status).toBe(400)
    role = 'agent'
    expect((await secretPost(post(`/api/forms/${FORM}/webhook-secret`), params(FORM))).status).toBe(403)
    expect(fake.tables.form_webhook_secrets).toEqual([])
  })
})

describe('POST /api/forms/:id/rotate', () => {
  it('gives the form a new public id, clears "detected", and logs it', async () => {
    const res = await rotatePost(post(`/api/forms/${FORM}/rotate`), params(FORM))
    expect(res.status).toBe(200)
    const { public_id } = await res.json()
    expect(public_id).not.toBe(PUB)
    expect(fake.tables.forms[0]).toMatchObject({ public_id, embed_last_seen_at: null })
    expect(fake.tables.form_audit_events).toEqual([expect.objectContaining({ form_id: FORM, action: 'rotate', actor_id: ADMIN })])
  })

  it('admins only; website forms only; never another workspace’s form', async () => {
    expect((await rotatePost(post(`/api/forms/${HOSTED}/rotate`), params(HOSTED))).status).toBe(400)
    expect(fake.tables.forms[1].public_id).toBe("HoStEdFoRm123456")
    expect((await rotatePost(post(`/api/forms/${OTHER_FORM}/rotate`), params(OTHER_FORM))).status).toBe(404)
    expect(fake.tables.forms[2].public_id).toBe('OtHeRfOrM1234567')
    role = 'agent'
    expect((await rotatePost(post(`/api/forms/${FORM}/rotate`), params(FORM))).status).toBe(403)
    expect(fake.tables.forms[0].public_id).toBe(PUB)
  })
})

describe('POST /api/forms/:id/retry', () => {
  it('resets the failed responses of this form and ingests them again (agents may)', async () => {
    role = 'agent'
    const res = await retryPost(post(`/api/forms/${FORM}/retry`), params(FORM))
    expect(await res.json()).toEqual({ retried: 1, more: false })
    expect(fake.tables.form_responses[0]).toMatchObject({ ingest_attempts: 0, ingest_error: null })
    // The other workspace's failure is untouched.
    expect(fake.tables.form_responses[2]).toMatchObject({ ingest_error: 'x' })
    await Promise.all(h.afterTasks.map((fn) => fn()))
    expect(h.ingest).toHaveBeenCalledWith(fake.db, 'A', 'aaaa0000-0000-4000-8000-000000000001')
    expect(fake.tables.form_audit_events).toEqual([expect.objectContaining({ action: 'retry', details: { count: 1 } })])
  })

  it('can retry one response, and viewers may not', async () => {
    const one = await retryPost(post(`/api/forms/${FORM}/retry`, { response_id: 'aaaa0000-0000-4000-8000-000000000002' }), params(FORM))
    expect(await one.json()).toEqual({ retried: 0, more: false })
    expect((await retryPost(post(`/api/forms/${FORM}/retry`, { response_id: 'nope' }), params(FORM))).status).toBe(400)
    role = 'viewer'
    expect((await retryPost(post(`/api/forms/${FORM}/retry`), params(FORM))).status).toBe(403)
  })
})

describe('GET /api/forms/options', () => {
  it('returns the workspace’s pickers to admins only', async () => {
    const body = await (await optionsGet()).json()
    expect(body).toMatchObject({ customFields: [{ id: 'cf1', name: 'Budget' }], members: [{ userId: ADMIN, name: 'Asha', role: 'admin' }], pipelines: [] })
    role = 'agent'
    expect((await optionsGet()).status).toBe(403)
  })
})
