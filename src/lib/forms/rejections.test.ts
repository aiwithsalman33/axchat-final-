import { beforeEach, describe, expect, it } from 'vitest'
import { makeFakeDb, type FakeDb } from '@/lib/meta/testing/fake-db'
import { KEEP_PER_FORM, pruneRejections, recordRejection, resetRejectionThrottle, shouldRecord } from './rejections'

let fake: FakeDb
const NOW = new Date('2026-12-14T10:00:00.000Z')
const row = (i: number, extra: Record<string, unknown> = {}) => ({
  id: `old-${i}`,
  account_id: 'A',
  form_id: 'F',
  at: new Date(NOW.getTime() - (i + 1) * 60_000).toISOString(),
  method: 'script',
  reason: 'spam',
  origin: null,
  ip_hash: null,
  ...extra,
})

beforeEach(() => {
  process.env.AUTH_SECRET = 'z'.repeat(40)
  resetRejectionThrottle()
  fake = makeFakeDb({
    forms: [{ id: 'F', account_id: 'A' }, { id: 'G', account_id: 'B' }],
    form_rejections: [],
  })
})

describe('recordRejection', () => {
  it('stores the reason, the bare origin and a hashed IP, and marks the form', async () => {
    await recordRejection(fake.db, { accountId: 'A', formId: 'F', method: 'script', reason: 'origin_not_allowed', origin: 'https://Shop.Example.com/path?q=1', ip: '203.0.113.9', now: NOW })
    expect(fake.tables.form_rejections).toEqual([
      expect.objectContaining({ account_id: 'A', form_id: 'F', method: 'script', reason: 'origin_not_allowed', origin: 'https://shop.example.com' }),
    ])
    const stored = fake.tables.form_rejections[0]
    expect(stored.ip_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(stored)).not.toContain('203.0.113.9')
    expect(fake.tables.forms[0]).toMatchObject({ embed_last_rejected_at: NOW.toISOString(), embed_last_rejected_reason: 'origin_not_allowed' })
    expect(fake.tables.forms[1].embed_last_rejected_at).toBeUndefined()
  })

  it('writes the same refusal at most once per 10 seconds; a different reason still counts', async () => {
    const base = { accountId: 'A', formId: 'F', publicId: 'PUB', method: 'webhook' as const, reason: 'bad_secret' as const, ip: '1.2.3.4' }
    await recordRejection(fake.db, { ...base, now: NOW })
    await recordRejection(fake.db, { ...base, now: new Date(NOW.getTime() + 5_000) })
    expect(shouldRecord('PUB', 'webhook', 'bad_secret', null, NOW.getTime() + 5_000)).toBe(false)
    await recordRejection(fake.db, { ...base, reason: 'too_large', now: new Date(NOW.getTime() + 5_000) })
    await recordRejection(fake.db, { ...base, now: new Date(NOW.getTime() + 10_000) })
    expect(fake.tables.form_rejections.map((r) => r.reason)).toEqual(['bad_secret', 'too_large', 'bad_secret'])
  })

  it('keeps only the newest 50 per form and leaves other forms alone', async () => {
    fake.tables.form_rejections.push(...Array.from({ length: KEEP_PER_FORM }, (_, i) => row(i)))
    fake.tables.form_rejections.push(row(0, { id: 'other', account_id: 'B', form_id: 'G' }))
    await recordRejection(fake.db, { accountId: 'A', formId: 'F', method: 'script', reason: 'spam', ip: 'unknown', now: NOW })
    const mine = fake.tables.form_rejections.filter((r) => r.form_id === 'F')
    expect(mine).toHaveLength(KEEP_PER_FORM)
    expect(mine.some((r) => r.id === `old-${KEEP_PER_FORM - 1}`)).toBe(false)
    expect(fake.tables.form_rejections.some((r) => r.id === 'other')).toBe(true)
  })
})

describe('pruneRejections', () => {
  it('drops refusals older than 30 days', async () => {
    fake.tables.form_rejections.push(
      row(0, { id: 'new', at: '2026-12-01T00:00:00.000Z' }),
      row(0, { id: 'old', at: '2026-11-01T00:00:00.000Z' }),
    )
    expect(await pruneRejections(fake.db, NOW)).toBe(1)
    expect(fake.tables.form_rejections.map((r) => r.id)).toEqual(['new'])
  })
})
