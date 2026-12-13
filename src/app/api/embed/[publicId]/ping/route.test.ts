import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeFakeDb, type FakeDb } from '@/lib/meta/testing/fake-db'

vi.mock('@/lib/db/server', () => ({ serviceDb: () => fake.db }))

import { __resetRateLimitForTests, RATE_LIMITS } from '@/lib/rate-limit'
import { embedBaseSchema } from '@/lib/forms/website-embed'
import { POST } from './route'

let fake: FakeDb
const PUB = 'EmBeDfOrM1234567'
const SITE = 'https://www.example-site.com'

const formRow = (extra: Record<string, unknown> = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  account_id: 'A',
  public_id: PUB,
  kind: 'embed',
  title: 'Contact us',
  status: 'published',
  version: 1,
  schema: embedBaseSchema(),
  published_schema: embedBaseSchema(),
  settings: { require_captcha: false, allowed_origins: ['https://*.example-site.com'] },
  theme: {},
  response_count: 0,
  deleted_at: null,
  embed_last_seen_at: null,
  embed_last_seen_origin: null,
  ...extra,
})

beforeEach(() => {
  __resetRateLimitForTests()
  fake = makeFakeDb({
    forms: [formRow()],
    accounts: [{ id: 'A', name: 'Acme', lead_phone_country_code: '1' }],
  })
})

let ip = 0
const ping = (origin: string | null = SITE, publicId = PUB, fixedIp?: string) =>
  POST(
    new Request(`http://app.test/api/embed/${publicId}/ping`, {
      method: 'POST',
      headers: { ...(origin ? { origin } : {}), 'x-real-ip': fixedIp ?? `10.1.0.${++ip}` },
    }),
    { params: Promise.resolve({ publicId }) },
  )

describe('POST /api/embed/:publicId/ping', () => {
  it('records when and on which allowed site the script ran (a "*." subdomain too)', async () => {
    const res = await ping()
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE)
    expect(fake.tables.forms[0]).toMatchObject({ embed_last_seen_origin: SITE, embed_last_seen_at: expect.any(String) })
  })

  it('writes at most every few minutes', async () => {
    const earlier = new Date(Date.now() - 60_000).toISOString()
    fake.tables.forms[0].embed_last_seen_at = earlier
    fake.tables.forms[0].embed_last_seen_origin = 'https://old.example-site.com'
    await ping()
    expect(fake.tables.forms[0]).toMatchObject({ embed_last_seen_at: earlier, embed_last_seen_origin: 'https://old.example-site.com' })
  })

  it('a site that is not listed, no origin or an unknown id: 204, no CORS, nothing stored', async () => {
    for (const [origin, id] of [
      ['https://evil.example', PUB],
      [null, PUB],
      [SITE, 'UnKnOwNfOrM12345'],
    ] as const) {
      const res = await ping(origin, id)
      expect(res.status).toBe(204)
      expect(res.headers.get('access-control-allow-origin')).toBeNull()
    }
    expect(fake.tables.forms[0].embed_last_seen_at).toBeNull()
  })

  it('a paused form still records the script (it is still installed), so "detected" stays true while paused', async () => {
    fake.tables.forms[0].status = 'closed'
    expect((await ping()).status).toBe(204)
    expect(fake.tables.forms[0].embed_last_seen_origin).toBe(SITE)
  })

  it('is rate limited per IP and form, still answering 204', async () => {
    for (let i = 0; i < RATE_LIMITS.embedPing.limit; i++) await ping(SITE, PUB, '10.9.9.9')
    fake.tables.forms[0].embed_last_seen_at = null
    const res = await ping(SITE, PUB, '10.9.9.9')
    expect(res.status).toBe(204)
    expect(fake.tables.forms[0].embed_last_seen_at).toBeNull()
  })
})
