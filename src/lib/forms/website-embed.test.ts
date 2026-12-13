import { describe, expect, it } from 'vitest'
import { contactFromAnswers } from './submission'
import { defaultSettings } from './schema'
import {
  autoCaptureSnippet,
  cleanText,
  contactTargetFor,
  decodeEmbedBody,
  embedAnswers,
  embedBaseSchema,
  isAllowedOrigin,
  isValidSnapshot,
  manualSnippet,
  normalizeOrigin,
  parseEmbedBody,
} from './website-embed'

describe('normalizeOrigin', () => {
  it('turns what people type into scheme://host[:port]', () => {
    expect(normalizeOrigin('example.com')).toBe('https://example.com')
    expect(normalizeOrigin('https://www.Example.com/contact?x=1')).toBe('https://www.example.com')
    expect(normalizeOrigin('http://localhost:3000/')).toBe('http://localhost:3000')
  })
  it('refuses what is not a website', () => {
    expect(normalizeOrigin('')).toBeNull()
    expect(normalizeOrigin('javascript:alert(1)')).toBeNull()
    expect(normalizeOrigin('ftp://example.com')).toBeNull()
    expect(normalizeOrigin('https://user:pw@example.com')).toBeNull()
    expect(normalizeOrigin('not a site')).toBeNull()
  })
})

describe('isAllowedOrigin', () => {
  const allowed = ['https://www.gameon.in']
  it('matches scheme, host and port exactly', () => {
    expect(isAllowedOrigin('https://www.gameon.in', allowed)).toBe(true)
    expect(isAllowedOrigin('https://WWW.GAMEON.IN', allowed)).toBe(true)
    expect(isAllowedOrigin('http://www.gameon.in', allowed)).toBe(false)
    expect(isAllowedOrigin('https://gameon.in', allowed)).toBe(false)
    expect(isAllowedOrigin('https://evil.www.gameon.in', allowed)).toBe(false)
    expect(isAllowedOrigin('https://www.gameon.in.evil.com', allowed)).toBe(false)
    expect(isAllowedOrigin('https://www.gameon.in:8443', allowed)).toBe(false)
  })
  it('never allows a missing or opaque origin, and localhost only when listed', () => {
    expect(isAllowedOrigin(null, allowed)).toBe(false)
    expect(isAllowedOrigin('null', ['null'])).toBe(false)
    expect(isAllowedOrigin('http://localhost:3000', allowed)).toBe(false)
    expect(isAllowedOrigin('http://localhost:3000', ['http://localhost:3000'])).toBe(true)
  })
})

describe('decodeEmbedBody', () => {
  it('reads JSON, text/plain JSON and form posts', () => {
    expect(decodeEmbedBody('{"fields":{"a":"1"}}', 'application/json')).toEqual({ fields: { a: '1' } })
    expect(decodeEmbedBody('{"fields":{"a":"1"}}', 'text/plain;charset=UTF-8')).toEqual({ fields: { a: '1' } })
    expect(decodeEmbedBody('name=Ravi&topic=a&topic=b&ts=5', 'application/x-www-form-urlencoded')).toEqual({
      name: 'Ravi',
      topic: ['a', 'b'],
      ts: 5,
    })
  })
  it('refuses anything else', () => {
    expect(decodeEmbedBody('nope', 'application/json')).toBeNull()
    expect(decodeEmbedBody('[1]', 'application/json')).toBeNull()
    expect(decodeEmbedBody('--x', 'multipart/form-data; boundary=x')).toBeNull()
  })
})

describe('parseEmbedBody', () => {
  const now = 1_000_000
  it('keeps every field under its own key, cleaned', () => {
    const input = parseEmbedBody(
      {
        submission_id: 'sub_12345678',
        fields: {
          name: '  <b>Ravi</b> Kumar ',
          area_sqft: 1200,
          'Preferred Time': 'Evening',
          extras: ['lights', 'net'],
          empty: '   ',
          nested: { a: 1 },
          password: 'hunter2',
          _token: 'csrf',
          'cf-turnstile-response': 'x',
          note: 'price < 5000 is fine',
        },
        page_url: 'https://www.gameon.in/turf?utm_source=google&utm_campaign=summer',
        referrer: 'javascript:alert(1)',
        ts: now - 8000,
      },
      now,
    )
    expect(input.submissionId).toBe('sub_12345678')
    expect(input.fields).toEqual([
      ['name', 'Ravi Kumar'],
      ['area_sqft', '1200'],
      ['Preferred Time', 'Evening'],
      ['extras', 'lights, net'],
      ['note', 'price < 5000 is fine'],
    ])
    expect(input.utm).toEqual({ utm_source: 'google', utm_campaign: 'summer' })
    expect(input.referrer).toBeNull()
    expect(input.elapsedMs).toBe(8000)
    expect(input.honeypot).toBe('')
  })

  it('takes a flat form post as fields, minus the envelope', () => {
    const input = parseEmbedBody({ name: 'Ravi', phone: '98765 43210', website: 'spam.biz', utm_source: 'fb', elapsed_ms: 5000 }, now)
    expect(input.fields).toEqual([
      ['name', 'Ravi'],
      ['phone', '98765 43210'],
    ])
    expect(input.honeypot).toBe('spam.biz')
    expect(input.utm).toEqual({ utm_source: 'fb' })
    expect(input.elapsedMs).toBe(5000)
  })

  it("keeps a site's real 'website' question inside fields (only the envelope's is the honeypot)", () => {
    const input = parseEmbedBody({ fields: { website: 'https://mysite.in' }, website: '' }, now)
    expect(input.fields).toEqual([['website', 'https://mysite.in']])
    expect(input.honeypot).toBe('')
  })

  it('drops a bad submission id, and timing from the future', () => {
    const input = parseEmbedBody({ submission_id: 'x', fields: { a: 'b' }, ts: now + 10_000 }, now)
    expect(input.submissionId).toBeNull()
    expect(input.elapsedMs).toBeNull()
  })

  it('caps the number of fields and their length', () => {
    const fields = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`f${i}`, 'x'.repeat(9000)]))
    const input = parseEmbedBody({ fields }, now)
    expect(input.fields).toHaveLength(60)
    expect(input.fields[0][1]).toHaveLength(5000)
  })
})

describe('cleanText', () => {
  it('strips tags and control characters', () => {
    expect(cleanText('<script>alert(1)</script>hi\u0000 there', 100)).toBe('alert(1)hi there')
  })
})

describe('embedAnswers', () => {
  it('maps the usual contact names and keeps the rest as other details', () => {
    expect(contactTargetFor('Your-Name')).toBe('name')
    expect(contactTargetFor('WhatsApp')).toBe('phone')
    expect(contactTargetFor('contact number')).toBe('phone')
    expect(contactTargetFor('turf_type')).toBeNull()

    const { schema, answers } = embedAnswers([
      ['full_name', 'Ravi Kumar'],
      ['Email', 'RAVI@Example.com'],
      ['mobile', '98765 43210'],
      ['phone', '011 2345678'],
      ['area_sqft', '1200'],
      ['turf type', 'Premium'],
      ['turf-type', 'Basic'],
    ])
    expect(isValidSnapshot(schema)).toBe(true)
    const [contact, other] = schema.sections
    expect(contact.fields.map((f) => [f.id, f.maps_to])).toEqual([
      ['full_name', 'name'],
      ['Email', 'email'],
      ['mobile', 'phone'],
    ])
    expect(other.title).toBe('Other details')
    expect(other.fields.map((f) => [f.id, f.label])).toEqual([
      ['phone', 'phone'],
      ['area_sqft', 'area_sqft'],
      ['turf_type', 'turf type'],
      ['turf-type', 'turf-type'],
    ])
    expect(answers.Email).toBe('ravi@example.com')
    expect(answers.turf_type).toBe('Premium')
  })

  it('makes unique, valid ids for any key', () => {
    const { schema } = embedAnswers([
      ['data[email]', 'x'],
      ['data[email]!', 'y'],
      ['__contact', 'z'],
      ['ü', 'w'],
    ])
    expect(isValidSnapshot(schema)).toBe(true)
    expect(schema.sections[1].fields.map((f) => f.id)).toEqual(['data_email', 'data_email_2', 'contact', 'field'])
  })

  it('an email that is not an email is kept as a detail, not the contact email', () => {
    const { schema } = embedAnswers([['email', 'not-an-email']])
    expect(schema.sections[0].fields).toEqual([])
    expect(schema.sections[1].fields[0].maps_to).toBeUndefined()
  })

  it('phone → E.164 with the workspace country; the raw text when it does not parse', () => {
    const settings = defaultSettings()
    const a = embedAnswers([
      ['name', 'Ravi'],
      ['phone', '98765 43210'],
    ])
    expect(contactFromAnswers(a.schema, settings, a.answers, '91')).toMatchObject({ name: 'Ravi', phone: '+919876543210', phoneRaw: null })
    const b = embedAnswers([['tel', 'call me']])
    expect(contactFromAnswers(b.schema, settings, b.answers, '91')).toMatchObject({ phone: null, phoneRaw: 'call me' })
  })

  it('the base schema is valid', () => {
    expect(isValidSnapshot(embedBaseSchema())).toBe(true)
  })
})

describe('snippets', () => {
  it('point at the CRM origin with the real public id', () => {
    expect(autoCaptureSnippet('https://crm.example.com/', 'AbCdEfGhIjKl1234', '#contact-form')).toBe(
      '<script src="https://crm.example.com/embed.js" data-form="AbCdEfGhIjKl1234" data-selector="#contact-form" async></script>',
    )
    const manual = manualSnippet('https://crm.example.com', 'AbCdEfGhIjKl1234', { name: 'Ravi', estimate_total: 96000 })
    expect(manual).toContain('window.axchat.submit("AbCdEfGhIjKl1234"')
    expect(manual).toContain('"estimate_total": 96000')
  })
})
