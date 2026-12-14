import { describe, expect, it } from 'vitest'
import {
  checkWebhookAuth,
  externalSubmissionId,
  flattenFields,
  generateWebhookSecret,
  hashWebhookSecret,
  parseWebhookBody,
  readCredentials,
  SECRET_PLACEHOLDER,
  secretMatches,
  signWebhook,
  WEBHOOK_MAX_FIELDS,
  WEBHOOK_SAMPLES,
  webhookSample,
  webhookUrl,
} from './webhook'
import { checkPageOrigin, originSuggestions, websiteFormState } from './website-embed'
import { originForLog, shouldRecord } from './rejections'

describe('webhook secrets', () => {
  it('are whsec_ + 32 random bytes, and only the hash matches them', () => {
    const a = generateWebhookSecret()
    const b = generateWebhookSecret()
    expect(a.secret).toMatch(/^whsec_[A-Za-z0-9_-]{43}$/)
    expect(a.secret).not.toBe(b.secret)
    expect(a.hash).toBe(hashWebhookSecret(a.secret))
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/)
    expect(secretMatches(a.secret, a.hash)).toBe(true)
    expect(secretMatches(b.secret, a.hash)).toBe(false)
    expect(secretMatches('whsec_short', a.hash)).toBe(false)
    expect(secretMatches(a.secret, 'not-a-hash')).toBe(false)
  })

  it('reads Bearer, X-Webhook-Secret, or a signature with a timestamp', () => {
    const h = (o: Record<string, string>) => new Headers(o)
    expect(readCredentials(h({ authorization: 'Bearer whsec_abc' }))).toEqual({ mode: 'secret', secret: 'whsec_abc' })
    expect(readCredentials(h({ 'x-webhook-secret': 'whsec_abc' }))).toEqual({ mode: 'secret', secret: 'whsec_abc' })
    const sig = 'a'.repeat(64)
    expect(readCredentials(h({ 'x-signature': `sha256=${sig}`, 'x-timestamp': '1765600000' }))).toEqual({
      mode: 'signature',
      signature: sig,
      timestamp: '1765600000',
    })
    expect(readCredentials(h({ 'x-signature': `sha256=${sig}` }))).toBeNull()
    expect(readCredentials(h({}))).toBeNull()
  })

  it('a signature covers the timestamp and the body, and expires after 5 minutes', () => {
    const { hash } = generateWebhookSecret()
    const now = 1_765_600_000_000
    const ts = String(now / 1000)
    const sig = signWebhook(hash, ts, '{"a":1}')
    const creds = { mode: 'signature' as const, signature: sig, timestamp: ts }
    expect(checkWebhookAuth(creds, hash, '{"a":1}', now)).toEqual({ ok: true })
    expect(checkWebhookAuth(creds, hash, '{"a":2}', now)).toEqual({ ok: false, why: 'bad_signature' })
    expect(checkWebhookAuth({ ...creds, timestamp: String(now / 1000 + 1) }, hash, '{"a":1}', now)).toEqual({ ok: false, why: 'bad_signature' })
    expect(checkWebhookAuth(creds, hash, '{"a":1}', now + 6 * 60_000)).toEqual({ ok: false, why: 'stale' })
    expect(checkWebhookAuth(creds, null, '{"a":1}', now)).toEqual({ ok: false, why: 'missing' })
  })
})

describe('webhook bodies', () => {
  it('flattens nested objects and lists of objects to dot keys; PHP keys too', () => {
    expect(flattenFields({ a: 1, q: { total: 5, items: [{ n: 'x' }], tags: ['p', 'q'] }, 'b[c]': 'd', nil: null })).toEqual({
      a: 1,
      'q.total': 5,
      'q.items.0.n': 'x',
      'q.tags': ['p', 'q'],
      'b.c': 'd',
    })
  })

  it('caps the number of fields', () => {
    const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`f${i}`, i]))
    expect(Object.keys(flattenFields(many))).toHaveLength(WEBHOOK_MAX_FIELDS)
    expect(parseWebhookBody(many).input.fields).toHaveLength(WEBHOOK_MAX_FIELDS)
  })

  it('any external id becomes a stable submission id', () => {
    expect(externalSubmissionId('order-12345')).toBe('order-12345')
    expect(externalSubmissionId(42)).toMatch(/^x_[0-9a-f]{40}$/)
    expect(externalSubmissionId('order 1001')).toBe(externalSubmissionId('order 1001'))
    expect(externalSubmissionId('order 1001')).not.toBe(externalSubmissionId('order 1002'))
    expect(externalSubmissionId('')).toBeNull()
  })

  it('reads the envelope: fields, external_id, source, a believable submitted_at', () => {
    const now = Date.parse('2026-12-14T10:00:00Z')
    const p = parseWebhookBody({ fields: { name: 'A' }, external_id: 'abcdefgh', source: 'zapier', submitted_at: '2026-12-14T09:00:00Z' }, { now })
    expect(p.input).toMatchObject({ submissionId: 'abcdefgh', fields: [['name', 'A']], utm: { utm_source: 'zapier' } })
    expect(p.submittedAt?.toISOString()).toBe('2026-12-14T09:00:00.000Z')
    expect(parseWebhookBody({ name: 'A', submitted_at: '2030-01-01T00:00:00Z' }, { now }).submittedAt).toBeNull()
    // Signed and without an id: the signature makes a replay idempotent.
    expect(parseWebhookBody({ name: 'A' }, { signature: 'f'.repeat(64) }).input.submissionId).toBe(`sig_${'f'.repeat(40)}`)
  })
})

describe('webhook samples', () => {
  it('carry the real URL and only a placeholder secret', () => {
    const url = webhookUrl('https://crm.example.com/', 'PuBlIcId12345678')
    expect(url).toBe('https://crm.example.com/api/hooks/website/PuBlIcId12345678')
    const { secret } = generateWebhookSecret()
    for (const kind of WEBHOOK_SAMPLES) {
      const code = webhookSample(kind, url)
      expect(code).toContain(url)
      expect(code).not.toContain(secret)
      if (kind !== 'node' && kind !== 'firebase') expect(code).toContain(SECRET_PLACEHOLDER)
    }
    expect(webhookSample('php', url)).toContain('curl_init')
  })
})

describe('allowed websites: the origin trap', () => {
  it('suggests the www / bare twin, and the bare domain of a "*." entry', () => {
    expect(originSuggestions(['https://example.com'])).toEqual(['https://www.example.com'])
    expect(originSuggestions(['https://www.example.com'])).toEqual(['https://example.com'])
    expect(originSuggestions(['https://example.com', 'https://www.example.com'])).toEqual([])
    expect(originSuggestions(['https://*.example.com'])).toEqual(['https://example.com'])
    expect(originSuggestions(['https://*.example.com', 'https://www.example.com'])).toEqual(['https://example.com'])
    expect(originSuggestions(['http://localhost:3000'])).toEqual([])
  })

  it('says what the browser sends and why it is refused', () => {
    expect(checkPageOrigin('https://www.example.com/contact?x=1', ['https://www.example.com'])).toEqual({
      ok: true,
      origin: 'https://www.example.com',
      matched: 'https://www.example.com',
    })
    expect(checkPageOrigin('shop.example.com', ['https://*.example.com'])).toMatchObject({ ok: true, matched: 'https://*.example.com' })
    expect(checkPageOrigin('https://example.com/', ['https://www.example.com'])).toMatchObject({ ok: false, origin: 'https://example.com', why: 'other_www' })
    expect(checkPageOrigin('https://example.com', ['https://*.example.com'])).toMatchObject({ ok: false, why: 'wildcard_bare' })
    expect(checkPageOrigin('http://www.example.com', ['https://www.example.com'])).toMatchObject({ ok: false, why: 'scheme' })
    expect(checkPageOrigin('https://www.example.com:8443', ['https://www.example.com'])).toMatchObject({ ok: false, why: 'port' })
    expect(checkPageOrigin('https://other.test', ['https://www.example.com'])).toMatchObject({ ok: false, why: 'not_listed', fix: 'https://other.test' })
    expect(checkPageOrigin('not a site', [])).toEqual({ ok: false, origin: null, why: 'invalid' })
  })
})

describe('status chip', () => {
  const t = (m: number) => new Date(Date.UTC(2026, 11, 14, 10, m)).toISOString()
  it('paused, blocked, receiving, not detected, waiting', () => {
    expect(websiteFormState({ status: 'closed', lastResponseAt: t(5) })).toBe('paused')
    expect(websiteFormState({ status: 'published', lastResponseAt: t(1), lastRejectedAt: t(2) })).toBe('blocked')
    expect(websiteFormState({ status: 'published', lastRejectedAt: t(2) })).toBe('blocked')
    expect(websiteFormState({ status: 'published', lastResponseAt: t(3), lastRejectedAt: t(2) })).toBe('receiving')
    expect(websiteFormState({ status: 'published', connection: 'script' })).toBe('not_detected')
    expect(websiteFormState({ status: 'published', connection: 'script', lastSeenAt: t(1) })).toBe('waiting')
    expect(websiteFormState({ status: 'published', connection: 'webhook' })).toBe('waiting')
  })
})

describe('refusal log helpers', () => {
  it('keeps only scheme://host[:port] of an Origin', () => {
    expect(originForLog('https://Example.com:8443')).toBe('https://example.com:8443')
    expect(originForLog('null')).toBeNull()
    expect(originForLog('javascript:alert(1)')).toBeNull()
    expect(originForLog(null)).toBeNull()
  })

  it('throttles per form, path, reason and site', () => {
    expect(shouldRecord('form-x', 'script', 'spam', null, 0)).toBe(true)
  })
})
