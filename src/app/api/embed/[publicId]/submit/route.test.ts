import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { makeFakeDb, type FakeDb } from '@/lib/meta/testing/fake-db'

const h = vi.hoisted(() => ({
  verify: vi.fn(async () => true),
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
vi.mock('@/lib/forms/turnstile', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/forms/turnstile')>()),
  verifyTurnstile: h.verify,
}))

import { __resetRateLimitForTests, checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { resetQuotaCache } from '@/lib/forms/embed-submit'
import { resetRejectionThrottle } from '@/lib/forms/rejections'
import { embedBaseSchema } from '@/lib/forms/website-embed'
import { OPTIONS, POST } from './route'

let fake: FakeDb
const PUB = 'EmBeDfOrM1234567'
const HOSTED_PUB = 'HoStEdFoRm123456'
const OTHER_PUB = 'OtHeRfOrM1234567'
const FORM = '11111111-1111-4111-8111-111111111111'
const SITE = 'https://www.example-site.com'

const formRow = (extra: Record<string, unknown> = {}) => ({
  id: FORM,
  account_id: 'A',
  public_id: PUB,
  kind: 'embed',
  title: 'Quote calculator',
  description: null,
  status: 'published',
  version: 1,
  schema: embedBaseSchema(),
  published_schema: embedBaseSchema(),
  settings: { require_captcha: false, allowed_origins: [SITE] },
  theme: {},
  response_count: 0,
  deleted_at: null,
  ...extra,
})

beforeEach(() => {
  process.env.AUTH_SECRET = 'z'.repeat(40)
  delete process.env.TURNSTILE_SECRET_KEY
  delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY
  __resetRateLimitForTests()
  resetQuotaCache()
  resetRejectionThrottle()
  delete process.env.EMBED_MONTHLY_QUOTA
  h.refresh.mockClear()
  h.verify.mockReset().mockResolvedValue(true)
  h.ingest.mockClear()
  h.afterTasks.length = 0
  fake = makeFakeDb({
    forms: [
      formRow(),
      // A hosted form is never reachable here.
      formRow({ id: '22222222-2222-4222-8222-222222222222', public_id: HOSTED_PUB, kind: 'hosted' }),
      // Another workspace's embed form, allowing the same site.
      formRow({ id: '33333333-3333-4333-8333-333333333333', public_id: OTHER_PUB, account_id: 'B' }),
    ],
    accounts: [
      { id: 'A', name: 'Acme', lead_phone_country_code: '91' },
      { id: 'B', name: 'Other', lead_phone_country_code: '1' },
    ],
    form_responses: [],
    form_rejections: [],
  })
})

const runAfter = () => Promise.all(h.afterTasks.splice(0).map((fn) => fn()))
const rejections = () => fake.tables.form_rejections
afterEach(() => vi.restoreAllMocks())

let ipSeq = 0
const ctx = (publicId = PUB) => ({ params: Promise.resolve({ publicId }) })

function req(
  body: unknown,
  opts: { origin?: string | null; ip?: string; contentType?: string; publicId?: string; raw?: string } = {},
): Request {
  const headers: Record<string, string> = {
    'content-type': opts.contentType ?? 'text/plain;charset=UTF-8',
    'x-real-ip': opts.ip ?? `10.0.0.${++ipSeq}`,
  }
  if (opts.origin !== null) headers.origin = opts.origin ?? SITE
  return new Request(`http://app.test/api/embed/${opts.publicId ?? PUB}/submit`, {
    method: 'POST',
    headers,
    body: opts.raw ?? JSON.stringify(body),
  })
}

const good = (extra: Record<string, unknown> = {}) => ({
  submission_id: 'sub_abcdefgh',
  fields: { name: 'Ravi Kumar', phone: '98765 43210', area_sqft: 1200, turf_type: 'Premium', estimate_total: '96,000' },
  page_url: `${SITE}/calculator?utm_source=google`,
  referrer: 'https://www.google.com/',
  website: '',
  elapsed_ms: 9000,
  ...extra,
})

const responses = () => fake.tables.form_responses as Record<string, unknown>[]

describe('POST /api/embed/:publicId/submit', () => {
  it('stores the submission, echoes the origin and ingests after the reply', async () => {
    const res = await POST(req(good()), ctx())
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE)
    expect(res.headers.get('vary')).toContain('Origin')
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.reference).toMatch(/^[A-Z0-9]{8}$/)

    expect(responses()).toHaveLength(1)
    const row = responses()[0]
    expect(row).toMatchObject({
      account_id: 'A',
      form_id: FORM,
      origin: 'embed',
      external_id: 'sub_abcdefgh',
      status: 'new',
      name: 'Ravi Kumar',
      phone: '+919876543210',
      phone_raw: null,
      utm: { utm_source: 'google' },
      page_url: `${SITE}/calculator?utm_source=google`,
    })
    // Unknown fields are kept under their own keys.
    expect(row.answers).toMatchObject({ area_sqft: '1200', turf_type: 'Premium', estimate_total: '96,000' })
    const labels = (row.schema_snapshot as { sections: { fields: { label: string }[] }[] }).sections.flatMap((s) =>
      s.fields.map((f) => f.label),
    )
    expect(labels).toEqual(['name', 'phone', 'area_sqft', 'turf_type', 'estimate_total'])

    expect(h.ingest).not.toHaveBeenCalled()
    await Promise.all(h.afterTasks.map((fn) => fn()))
    expect(h.ingest).toHaveBeenCalledWith(fake.db, 'A', row.id)
  })

  it('accepts a form-encoded post', async () => {
    const res = await POST(
      req(null, {
        contentType: 'application/x-www-form-urlencoded',
        raw: 'name=Asha&email=asha%40example.com&message=Hello&elapsed_ms=5000',
      }),
      ctx(),
    )
    expect(res.status).toBe(200)
    expect(responses()[0]).toMatchObject({ name: 'Asha', email: 'asha@example.com', phone: null, status: 'new' })
    expect(responses()[0].answers).toMatchObject({ message: 'Hello' })
  })

  it('refuses a site that is not listed, a missing Origin, and never sends "*"', async () => {
    for (const origin of ['https://evil.example', 'https://example-site.com', 'http://www.example-site.com', null]) {
      const res = await POST(req(good(), { origin }), ctx())
      expect(res.status).toBe(403)
      expect(res.headers.get('access-control-allow-origin')).toBeNull()
    }
    expect(responses()).toHaveLength(0)
  })

  it('accepts localhost only when it is listed', async () => {
    expect((await POST(req(good(), { origin: 'http://localhost:3000' }), ctx())).status).toBe(403)
    fake.tables.forms[0].settings = { allowed_origins: [SITE, 'http://localhost:3000'] }
    const res = await POST(req(good(), { origin: 'http://localhost:3000' }), ctx())
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3000')
  })

  it('never reaches a hosted form', async () => {
    const res = await POST(req(good(), { publicId: HOSTED_PUB }), ctx(HOSTED_PUB))
    expect(res.status).toBe(403)
    expect(responses()).toHaveLength(0)
  })

  it('takes the account from the form row, never the body', async () => {
    await POST(req(good({ account_id: 'B', fields: { name: 'X', account_id: 'B', email: 'x@example.com' } })), ctx())
    await POST(req(good({ submission_id: 'sub_otherform' }), { publicId: OTHER_PUB }), ctx(OTHER_PUB))
    expect(responses().map((r) => [r.account_id, r.form_id])).toEqual([
      ['A', FORM],
      ['B', '33333333-3333-4333-8333-333333333333'],
    ])
    // The other workspace's phone country applies to its own form.
    expect(responses()[1].phone).toBe('+19876543210')
  })

  it('a repeat of the submission_id merges into the same response (latest value per key), then refreshes the CRM', async () => {
    const first = await (await POST(req(good()), ctx())).json()
    const again = await (await POST(req(good({ fields: { name: 'Changed', delivery: 'Yes' } })), ctx())).json()
    expect(again).toEqual(first)
    expect(responses()).toHaveLength(1)
    expect(responses()[0]).toMatchObject({ name: 'Changed', phone: '+919876543210' })
    expect(responses()[0].answers).toMatchObject({ name: 'Changed', area_sqft: '1200', delivery: 'Yes' })
    expect(responses()[0].merged_at).toEqual(expect.any(String))
    expect(h.afterTasks).toHaveLength(2)
    await Promise.all(h.afterTasks.map((fn) => fn()))
    expect(h.ingest).toHaveBeenCalledTimes(1)
    expect(h.refresh).toHaveBeenCalledWith(fake.db, 'A', responses()[0].id)
  })

  it('a repeat that trips the spam checks never changes what was stored', async () => {
    await POST(req(good()), ctx())
    const res = await POST(req(good({ fields: { name: 'Bot' }, website: 'http://spam.biz' })), ctx())
    expect(await res.json()).toEqual({ ok: true, reference: null })
    expect(responses()[0].name).toBe('Ravi Kumar')
    await runAfter()
    expect(h.ingest).toHaveBeenCalledTimes(1)
    expect(h.refresh).not.toHaveBeenCalled()
    expect(rejections()).toEqual([expect.objectContaining({ reason: 'spam', method: 'script', origin: SITE })])
  })

  it('stores honeypot and too-fast submissions as spam, with the same success reply', async () => {
    const trap = await POST(req(good({ submission_id: 'sub_trap0001', website: 'http://spam.biz' })), ctx())
    const fast = await POST(req(good({ submission_id: 'sub_fast0001', elapsed_ms: 300 })), ctx())
    const timeless = await POST(req(good({ submission_id: 'sub_none0001', elapsed_ms: undefined })), ctx())
    for (const res of [trap, fast, timeless]) {
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, reference: null })
    }
    expect(responses().map((r) => [r.status, r.spam_reason])).toEqual([
      ['spam', 'honeypot'],
      ['spam', 'too_fast'],
      ['spam', 'too_fast'],
    ])
    await runAfter()
    expect(h.ingest).not.toHaveBeenCalled()
    // Noted for the dashboard, at most once every few seconds per form, path, reason and site.
    expect(rejections()).toEqual([expect.objectContaining({ form_id: FORM, account_id: 'A', reason: 'spam' })])
    expect(JSON.stringify(rejections())).not.toContain('Ravi')
  })

  it('rate limits per IP and form', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) {
      const res = await POST(req(good({ submission_id: `sub_rate00${String(i).padStart(2, '0')}` }), { ip: '10.9.9.9' }), ctx())
      statuses.push(res.status)
    }
    expect(statuses).toEqual([...Array(10).fill(200), 429])
    // Another IP is not affected.
    expect((await POST(req(good({ submission_id: 'sub_rate0099' }), { ip: '10.9.9.8' }), ctx())).status).toBe(200)
  })

  it('refuses a body over the size cap', async () => {
    const big = JSON.stringify(good({ fields: { note: 'x'.repeat(70 * 1024) } }))
    const res = await POST(req(null, { raw: big }), ctx())
    expect(res.status).toBe(413)
    expect(responses()).toHaveLength(0)
  })

  it('refuses a body that is not JSON or a form', async () => {
    expect((await POST(req(null, { raw: 'not json' }), ctx())).status).toBe(400)
    expect((await POST(req(null, { raw: 'a', contentType: 'multipart/form-data; boundary=x' }), ctx())).status).toBe(400)
  })

  it('a paused form answers a neutral 200 and stores nothing', async () => {
    fake.tables.forms[0].status = 'closed'
    const res = await POST(req(good()), ctx())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, reference: null })
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE)
    expect(responses()).toHaveLength(0)
    await runAfter()
    expect(h.ingest).not.toHaveBeenCalled()
    expect(rejections()).toEqual([expect.objectContaining({ reason: 'paused', method: 'script' })])
    expect(fake.tables.forms[0]).toMatchObject({ embed_last_rejected_reason: 'paused', embed_last_rejected_at: expect.any(String) })
  })

  it('a site that is not listed gets the generic 403; the dashboard learns which site it was', async () => {
    const res = await POST(req(good(), { origin: 'https://example-site.com' }), ctx())
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ ok: false, code: 'forbidden' })
    await runAfter()
    expect(rejections()).toEqual([
      expect.objectContaining({ reason: 'origin_not_allowed', origin: 'https://example-site.com', ip_hash: expect.stringMatching(/^[0-9a-f]{64}$/) }),
    ])
    // An unknown public id: nothing to attach it to.
    await POST(req(good(), { publicId: 'UnKnOwNfOrM12345' }), ctx('UnKnOwNfOrM12345'))
    await runAfter()
    expect(rejections()).toHaveLength(1)
  })

  it('notes too-large and unreadable bodies, and a rate-limited flood once', async () => {
    await POST(req(null, { raw: JSON.stringify(good({ fields: { note: 'x'.repeat(70 * 1024) } })) }), ctx())
    await POST(req(null, { raw: 'not json' }), ctx())
    for (let i = 0; i < 14; i++) await POST(req(good({ submission_id: `sub_flood0${String(i).padStart(2, '0')}` }), { ip: '10.7.7.7' }), ctx())
    await runAfter()
    expect(rejections().map((r) => r.reason).sort()).toEqual(['invalid_body', 'rate_limited', 'too_large'])
  })

  it('caps one form across every IP', async () => {
    for (let i = 0; i < RATE_LIMITS.embedFormBurst.limit; i++) checkRateLimit(`embed-form:${PUB}`, RATE_LIMITS.embedFormBurst)
    expect((await POST(req(good()), ctx())).status).toBe(429)
    // Another form (another workspace) is not affected.
    expect((await POST(req(good(), { publicId: OTHER_PUB }), ctx(OTHER_PUB))).status).toBe(200)
  })

  it("stops at the workspace's monthly quota", async () => {
    process.env.EMBED_MONTHLY_QUOTA = '2'
    const codes: unknown[] = []
    for (let i = 0; i < 3; i++) {
      const res = await POST(req(good({ submission_id: `sub_quota00${i}` })), ctx())
      codes.push(res.status === 200 ? 200 : (await res.json()).code)
    }
    expect(codes).toEqual([200, 200, 'quota_exceeded'])
    expect(responses()).toHaveLength(2)
    // Another workspace has its own quota.
    expect((await POST(req(good(), { publicId: OTHER_PUB }), ctx(OTHER_PUB))).status).toBe(200)
  })

  it('accepts a subdomain of a "*." site', async () => {
    fake.tables.forms[0].settings = { allowed_origins: ['https://*.example-site.com'] }
    const res = await POST(req(good(), { origin: 'https://shop.example-site.com' }), ctx())
    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBe('https://shop.example-site.com')
    expect((await POST(req(good({ submission_id: 'sub_apex0001' }), { origin: 'https://example-site.com' }), ctx())).status).toBe(403)
  })

  it('uses the form mapping and the field hints the script sends', async () => {
    fake.tables.forms[0].settings = { allowed_origins: [SITE], embed_mapping: { ref: 'ignore' } }
    await POST(
      req(good({ fields: { m1: '98765 43210', ref: 'X1', area: '1200' }, meta: { m1: { label: 'Your mobile', type: 'tel' } } })),
      ctx(),
    )
    expect(responses()[0]).toMatchObject({ phone: '+919876543210' })
    expect(responses()[0].answers).toEqual({ m1: '98765 43210', area: '1200' })
  })

  it('checks Turnstile when the form asks for it', async () => {
    process.env.TURNSTILE_SECRET_KEY = 'secret'
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'site'
    fake.tables.forms[0].settings = { allowed_origins: [SITE], require_captcha: true }
    expect((await POST(req(good()), ctx())).status).toBe(400)
    h.verify.mockResolvedValueOnce(false)
    expect((await POST(req(good({ captcha: 'bad' })), ctx())).status).toBe(400)
    expect((await POST(req(good({ captcha: 'tok' })), ctx())).status).toBe(200)
  })
})

describe('OPTIONS /api/embed/:publicId/submit', () => {
  const preflight = (origin: string | null, publicId = PUB) =>
    new Request(`http://app.test/api/embed/${publicId}/submit`, {
      method: 'OPTIONS',
      headers: origin ? { origin, 'access-control-request-method': 'POST' } : {},
    })

  it('allows a listed site, echoing it', async () => {
    const res = await OPTIONS(preflight(SITE), ctx())
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE)
    expect(res.headers.get('access-control-allow-methods')).toContain('POST')
    expect(res.headers.get('access-control-allow-headers')).toContain('Content-Type')
  })

  it('refuses everything else', async () => {
    expect((await OPTIONS(preflight('https://evil.example'), ctx())).status).toBe(403)
    expect((await OPTIONS(preflight(null), ctx())).status).toBe(403)
    expect((await OPTIONS(preflight(SITE, HOSTED_PUB), ctx(HOSTED_PUB))).status).toBe(403)
    expect((await OPTIONS(preflight(SITE, 'nope'), ctx('nope'))).status).toBe(403)
  })
})
