import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeFakeDb, type FakeDb } from '@/lib/meta/testing/fake-db'

const h = vi.hoisted(() => ({
  ingest: vi.fn(async () => ({ status: 'done' })),
  refresh: vi.fn(async () => ({ status: 'refreshed' })),
  afterTasks: [] as (() => Promise<void>)[],
}))
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: (fn: () => Promise<void>) => {
    h.afterTasks.push(fn)
  },
}))
vi.mock('@/lib/forms/ingest-response', () => ({ ingestFormResponse: h.ingest, refreshMergedResponse: h.refresh }))
vi.mock('@/lib/db/server', () => ({ serviceDb: () => fake.db }))

import { __resetRateLimitForTests, RATE_LIMITS } from '@/lib/rate-limit'
import { resetQuotaCache } from '@/lib/forms/embed-submit'
import { resetRejectionThrottle } from '@/lib/forms/rejections'
import { embedBaseSchema } from '@/lib/forms/website-embed'
import { generateWebhookSecret, signWebhook } from '@/lib/forms/webhook'
import { POST } from './route'

let fake: FakeDb
const PUB_A = 'WeBhOoKfOrMaaaa1'
const PUB_B = 'WeBhOoKfOrMbbbb1'
const FORM_A = '11111111-1111-4111-8111-111111111111'
const FORM_B = '33333333-3333-4333-8333-333333333333'
let secretA = ''
let secretB = ''
let hashA = ''

const formRow = (extra: Record<string, unknown>) => ({
  id: FORM_A,
  account_id: 'A',
  public_id: PUB_A,
  kind: 'embed',
  title: 'Quote calculator',
  description: null,
  status: 'published',
  version: 1,
  schema: embedBaseSchema(),
  published_schema: embedBaseSchema(),
  settings: { require_captcha: false, allowed_origins: [], embed_connection: 'webhook', deal_value_field: 'quote_total' },
  theme: {},
  response_count: 0,
  deleted_at: null,
  ...extra,
})

beforeEach(() => {
  process.env.AUTH_SECRET = 'z'.repeat(40)
  __resetRateLimitForTests()
  resetQuotaCache()
  resetRejectionThrottle()
  h.ingest.mockClear()
  h.refresh.mockClear()
  h.afterTasks.length = 0
  const a = generateWebhookSecret()
  const b = generateWebhookSecret()
  secretA = a.secret
  secretB = b.secret
  hashA = a.hash
  fake = makeFakeDb({
    forms: [formRow({}), formRow({ id: FORM_B, account_id: 'B', public_id: PUB_B })],
    accounts: [
      { id: 'A', name: 'Acme', lead_phone_country_code: '1' },
      { id: 'B', name: 'Other', lead_phone_country_code: '1' },
    ],
    form_webhook_secrets: [
      { form_id: FORM_A, account_id: 'A', secret_hash: a.hash },
      { form_id: FORM_B, account_id: 'B', secret_hash: b.hash },
    ],
    form_responses: [],
    form_rejections: [],
  })
})

let ipSeq = 0
function hook(
  body: unknown,
  opts: { secret?: string | null; headers?: Record<string, string>; publicId?: string; raw?: string; contentType?: string; ip?: string } = {},
) {
  const publicId = opts.publicId ?? PUB_A
  const secret = opts.secret === undefined ? secretA : opts.secret
  const headers: Record<string, string> = {
    'content-type': opts.contentType ?? 'application/json',
    'x-real-ip': opts.ip ?? `10.2.0.${++ipSeq}`,
    ...(secret ? { authorization: `Bearer ${secret}` } : {}),
    ...opts.headers,
  }
  return POST(new Request(`http://app.test/api/hooks/website/${publicId}`, { method: 'POST', headers, body: opts.raw ?? JSON.stringify(body) }), {
    params: Promise.resolve({ publicId }),
  })
}

const runAfter = () => Promise.all(h.afterTasks.splice(0).map((fn) => fn()))
const responses = () => fake.tables.form_responses
const rejections = () => fake.tables.form_rejections
const LEAD = { fields: { name: 'Visitor Name', email: 'visitor@example.com', phone: '+1 415 555 0100', message: 'Hi' } }

describe('POST /api/hooks/website/:publicId — auth', () => {
  it('a right secret with no Origin stores the response in the form’s workspace, as a webhook response', async () => {
    const res = await hook(LEAD)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({ ok: true, response_id: responses()[0].id })
    expect(responses()[0]).toMatchObject({ account_id: 'A', form_id: FORM_A, origin: 'webhook', status: 'new', email: 'visitor@example.com', phone: '+14155550100' })
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
    await runAfter()
    expect(h.ingest).toHaveBeenCalledWith(fake.db, 'A', responses()[0].id)
  })

  it('accepts X-Webhook-Secret too', async () => {
    expect((await hook(LEAD, { secret: null, headers: { 'x-webhook-secret': secretA } })).status).toBe(200)
  })

  it('a missing or wrong secret, an unknown id, a paused or a deleted form: the same 401', async () => {
    const replies = []
    replies.push(await hook(LEAD, { secret: null }))
    replies.push(await hook(LEAD, { secret: 'whsec_' + 'x'.repeat(43) }))
    replies.push(await hook(LEAD, { secret: 'not-a-secret' }))
    replies.push(await hook(LEAD, { publicId: 'UnKnOwNfOrM12345' }))
    fake.tables.forms[0].status = 'closed'
    replies.push(await hook(LEAD))
    fake.tables.forms[0].status = 'published'
    fake.tables.forms[0].deleted_at = '2026-12-01T00:00:00.000Z'
    replies.push(await hook(LEAD))
    for (const r of replies) {
      expect(r.status).toBe(401)
      expect(await r.json()).toEqual({ ok: false, error: 'unauthorized' })
    }
    expect(responses()).toHaveLength(0)
    await runAfter()
    // The dashboard knows why (wrong secret once per throttle window, and paused); never the secret itself.
    expect(rejections().map((r) => r.reason).sort()).toEqual(['bad_secret', 'paused'])
    expect(rejections().every((r) => r.method === 'webhook' && r.origin === null)).toBe(true)
    expect(JSON.stringify(rejections())).not.toContain('whsec_')
  })

  it('a form without a secret refuses every request', async () => {
    fake.tables.form_webhook_secrets = []
    expect((await hook(LEAD)).status).toBe(401)
  })

  it('a rotated secret replaces the old one at once', async () => {
    const next = generateWebhookSecret()
    fake.tables.form_webhook_secrets[0].secret_hash = next.hash
    expect((await hook(LEAD)).status).toBe(401)
    expect((await hook(LEAD, { secret: next.secret })).status).toBe(200)
  })
})

describe('signed requests (HMAC)', () => {
  const signed = (raw: string, ts: string, key = hashA) => ({
    secret: null,
    raw,
    headers: { 'x-timestamp': ts, 'x-signature': `sha256=${signWebhook(key, ts, raw)}` },
  })
  const now = () => String(Math.floor(Date.now() / 1000))

  it('accepts a fresh signature over the exact body', async () => {
    const raw = JSON.stringify(LEAD)
    expect((await hook(null, signed(raw, now()))).status).toBe(200)
  })

  it('refuses a stale timestamp, a changed body and another form’s key', async () => {
    const raw = JSON.stringify(LEAD)
    const old = String(Math.floor(Date.now() / 1000) - 6 * 60)
    expect((await hook(null, signed(raw, old))).status).toBe(401)
    const s = signed(raw, now())
    expect((await hook(null, { ...s, raw: raw.replace('Hi', 'Bye') })).status).toBe(401)
    const other = fake.tables.form_webhook_secrets[1].secret_hash as string
    expect((await hook(null, signed(raw, now(), other))).status).toBe(401)
    expect(responses()).toHaveLength(0)
  })

  it('a replay of the same signed request is stored once', async () => {
    const s = signed(JSON.stringify(LEAD), now())
    const first = await (await hook(null, s)).json()
    const again = await (await hook(null, s)).json()
    expect(again.response_id).toBe(first.response_id)
    expect(responses()).toHaveLength(1)
  })
})

describe('bodies', () => {
  it('a flat body with nested objects keeps everything under dot keys', async () => {
    await hook({
      name: 'Visitor Name',
      phone: '+1 415 555 0100',
      area_sqft: 1200,
      quote: { total: 4500, items: [{ name: 'Base', price: 4000 }, { name: 'Install', price: 500 }], tags: ['a', 'b'] },
      website: 'https://visitor.example',
    })
    const r = responses()[0]
    expect(r.answers).toMatchObject({
      area_sqft: '1200',
      quote_total: '4500',
      quote_items_0_name: 'Base',
      quote_items_1_price: '500',
      quote_tags: 'a, b',
      // A server has no honeypot: "website" is just a field.
      website: 'https://visitor.example',
    })
    expect(r.status).toBe('new')
  })

  it('form-encoded bodies, PHP style keys included', async () => {
    const raw = 'name=Visitor+Name&phone=%2B14155550100&quote%5Btotal%5D=99&source=php-site'
    const res = await hook(null, { raw, contentType: 'application/x-www-form-urlencoded' })
    expect(res.status).toBe(200)
    expect(responses()[0].answers).toMatchObject({ quote_total: '99' })
    expect(responses()[0].utm).toEqual({ utm_source: 'php-site' })
  })

  it('400 with a reason for an unreadable or empty body', async () => {
    const bad = await hook(null, { raw: 'not json' })
    expect(bad.status).toBe(400)
    expect((await bad.json()).ok).toBe(false)
    expect((await hook({ fields: {} })).status).toBe(400)
  })

  it('never stores secrets or card numbers sent as fields', async () => {
    await hook({ fields: { name: 'Visitor Name', phone: '+14155550100', password: 'x', card_number: '4111111111111111' } })
    expect(Object.keys(responses()[0].answers as object)).toEqual(['name', 'phone'])
  })
})

describe('idempotency and merge', () => {
  it('a repeat of external_id returns the same response and merges new values', async () => {
    const first = await (await hook({ external_id: 'order 1001', fields: { name: 'Visitor Name', phone: '+14155550100' } })).json()
    const again = await (await hook({ external_id: 'order 1001', fields: { quote: { total: 750 } } })).json()
    expect(again.response_id).toBe(first.response_id)
    expect(responses()).toHaveLength(1)
    expect(responses()[0].answers).toMatchObject({ name: 'Visitor Name', quote_total: '750' })
    await runAfter()
    expect(h.ingest).toHaveBeenCalledTimes(1)
    expect(h.refresh).toHaveBeenCalledTimes(1)
  })
})

describe('isolation between workspaces', () => {
  it("workspace B's secret never opens workspace A's form, and A's never B's", async () => {
    expect((await hook(LEAD, { secret: secretB })).status).toBe(401)
    expect((await hook(LEAD, { publicId: PUB_B, secret: secretA })).status).toBe(401)
    expect(responses()).toHaveLength(0)
    const res = await hook(LEAD, { publicId: PUB_B, secret: secretB })
    expect(res.status).toBe(200)
    expect(responses()[0]).toMatchObject({ account_id: 'B', form_id: FORM_B })
  })

  it('an external_id already used in another workspace is a new response here', async () => {
    await hook({ external_id: 'shared-id-1', ...LEAD }, { publicId: PUB_B, secret: secretB })
    const res = await (await hook({ external_id: 'shared-id-1', ...LEAD })).json()
    expect(responses()).toHaveLength(2)
    expect(responses().find((r) => r.id === res.response_id)).toMatchObject({ account_id: 'A' })
  })
})

describe('limits', () => {
  it('refuses a body over 256 KB', async () => {
    const res = await hook({ fields: { name: 'x', note: 'y'.repeat(260 * 1024) } })
    expect(res.status).toBe(413)
    await runAfter()
    expect(rejections()).toEqual([expect.objectContaining({ reason: 'too_large' })])
  })

  it('rate limits per IP and form', async () => {
    const statuses: number[] = []
    for (let i = 0; i <= RATE_LIMITS.webhookSubmit.limit; i++) {
      const res = await hook({ external_id: `rate-${i}`, ...LEAD }, { ip: '10.9.9.9' })
      statuses.push(res.status)
    }
    expect(statuses.at(-1)).toBe(429)
    expect(statuses.slice(0, -1).every((s) => s === 200)).toBe(true)
  })

  it("stops at the workspace's monthly quota", async () => {
    process.env.EMBED_MONTHLY_QUOTA = '1'
    expect((await hook({ external_id: 'q-1', ...LEAD })).status).toBe(200)
    const res = await hook({ external_id: 'q-2', ...LEAD })
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ ok: false, error: 'quota_exceeded' })
    delete process.env.EMBED_MONTHLY_QUOTA
  })
})
