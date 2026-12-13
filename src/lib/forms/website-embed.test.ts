import { describe, expect, it } from 'vitest'
import { contactFromAnswers } from './submission'
import { defaultSettings } from './schema'
import {
  captureSnippet,
  cleanText,
  contactTargetFor,
  decodeEmbedBody,
  detectedFields,
  embedAnswers,
  embedBaseSchema,
  embedEntries,
  embedNotes,
  entriesFromSnapshot,
  isAllowedOrigin,
  isBroadSelector,
  isValidSnapshot,
  manualSnippet,
  mergeEntries,
  normalizeOrigin,
  parseEmbedBody,
  platformSnippet,
  testSubmissionFields,
  type EmbedAnswerOptions,
  type FieldHint,
} from './website-embed'

/** embedAnswers from [key, value] pairs (and hints by key). */
const ea = (pairs: [string, string][], opts: EmbedAnswerOptions = {}, hints: Record<string, FieldHint> = {}) =>
  embedAnswers(embedEntries({ fields: pairs, hints }), opts)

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
  const allowed = ['https://www.example-site.com']
  it('matches scheme, host and port exactly', () => {
    expect(isAllowedOrigin('https://www.example-site.com', allowed)).toBe(true)
    expect(isAllowedOrigin('https://WWW.EXAMPLE-SITE.COM', allowed)).toBe(true)
    expect(isAllowedOrigin('http://www.example-site.com', allowed)).toBe(false)
    expect(isAllowedOrigin('https://example-site.com', allowed)).toBe(false)
    expect(isAllowedOrigin('https://evil.www.example-site.com', allowed)).toBe(false)
    expect(isAllowedOrigin('https://www.example-site.com.evil.com', allowed)).toBe(false)
    expect(isAllowedOrigin('https://www.example-site.com:8443', allowed)).toBe(false)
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
        page_url: 'https://www.example-site.com/turf?utm_source=google&utm_campaign=summer',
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

    const { schema, answers } = ea([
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
    const { schema } = ea([
      ['data[email]', 'x'],
      ['data[email]!', 'y'],
      ['__contact', 'z'],
      ['ü', 'w'],
    ])
    expect(isValidSnapshot(schema)).toBe(true)
    expect(schema.sections[1].fields.map((f) => f.id)).toEqual(['data_email', 'data_email_2', 'contact', 'field'])
  })

  it('an email that is not an email is kept as a detail, not the contact email', () => {
    const { schema } = ea([['email', 'not-an-email']])
    expect(schema.sections[0].fields).toEqual([])
    expect(schema.sections[1].fields[0].maps_to).toBeUndefined()
  })

  it('phone → E.164 with the workspace country; the raw text when it does not parse', () => {
    const settings = defaultSettings()
    const a = ea([
      ['name', 'Ravi'],
      ['phone', '98765 43210'],
    ])
    expect(contactFromAnswers(a.schema, settings, a.answers, '91')).toMatchObject({ name: 'Ravi', phone: '+919876543210', phoneRaw: null })
    const b = ea([['tel', 'call me']])
    expect(contactFromAnswers(b.schema, settings, b.answers, '91')).toMatchObject({ phone: null, phoneRaw: 'call me' })
  })

  it('the base schema is valid', () => {
    expect(isValidSnapshot(embedBaseSchema())).toBe(true)
  })
})

describe('snippets', () => {
  it('point at the CRM origin with the real public id', () => {
    expect(captureSnippet('https://crm.example.com/', 'AbCdEfGhIjKl1234', 'selector', '#contact-form')).toBe(
      '<script src="https://crm.example.com/embed.js" data-form="AbCdEfGhIjKl1234" data-selector="#contact-form" async></script>',
    )
    const manual = manualSnippet('https://crm.example.com', 'AbCdEfGhIjKl1234', { name: 'Ravi', estimate_total: 96000 })
    expect(manual).toContain('window.axchat.submit("AbCdEfGhIjKl1234"')
    expect(manual).toContain('"estimate_total": 96000')
  })
})

describe('wildcard origins', () => {
  it('"*.example.com" means every subdomain (not the bare domain), same scheme and port', () => {
    expect(normalizeOrigin('*.Example.com')).toBe('https://*.example.com')
    expect(normalizeOrigin('http://*.example.com:8080/x')).toBe('http://*.example.com:8080')
    expect(normalizeOrigin('*.com')).toBeNull()
    expect(normalizeOrigin('*.localhost')).toBeNull()
    const allowed = ['https://*.example.com']
    expect(isAllowedOrigin('https://shop.example.com', allowed)).toBe(true)
    expect(isAllowedOrigin('https://a.b.example.com', allowed)).toBe(true)
    expect(isAllowedOrigin('https://example.com', allowed)).toBe(false)
    expect(isAllowedOrigin('http://shop.example.com', allowed)).toBe(false)
    expect(isAllowedOrigin('https://shop.example.com:8443', allowed)).toBe(false)
    expect(isAllowedOrigin('https://evilexample.com', allowed)).toBe(false)
    expect(isAllowedOrigin('https://example.com.evil.net', allowed)).toBe(false)
  })
})

describe('detection from the key, label, type and autocomplete', () => {
  it('reads common names any site uses', () => {
    expect(contactTargetFor('your-email')).toBe('email')
    expect(contactTargetFor('your-tel')).toBe('phone')
    expect(contactTargetFor('mobileNumber')).toBe('phone')
    expect(contactTargetFor('First Name')).toBe('first_name')
    expect(contactTargetFor('last-name')).toBe('last_name')
    expect(contactTargetFor('Company Name')).toBe('company')
    expect(contactTargetFor('Your full name')).toBe('name')
    expect(contactTargetFor('hotel')).toBeNull()
    expect(contactTargetFor('project name')).toBeNull()
    expect(contactTargetFor('estimate_total')).toBeNull()
  })

  it('uses the input type, autocomplete and label when the key says nothing', () => {
    expect(contactTargetFor('field_3', { type: 'email' })).toBe('email')
    expect(contactTargetFor('f4', { autocomplete: 'section-x given-name' })).toBe('first_name')
    expect(contactTargetFor('m1', { label: 'Your mobile *' })).toBe('phone')
    const { schema } = ea([['m1', '98765 43210']], {}, { m1: { label: 'Your mobile', type: 'tel' } })
    expect(schema.sections[0].fields[0]).toMatchObject({ id: 'm1', label: 'Your mobile', maps_to: 'phone' })
  })

  it('parses hints, and drops password, file and card fields by their hints', () => {
    const input = parseEmbedBody({
      fields: { m1: '1', pw: 'x', cv: 'y', c: '4111', ok: 'z' },
      meta: {
        m1: { label: '<b>Mobile</b>', type: 'tel', autocomplete: 'tel', extra: 'ignored' },
        pw: { type: 'password' },
        cv: { type: 'file' },
        c: { autocomplete: 'cc-number' },
        ok: 'not an object',
      },
    })
    expect(input.fields).toEqual([
      ['m1', '1'],
      ['ok', 'z'],
    ])
    expect(input.hints).toEqual({ m1: { label: 'Mobile', type: 'tel', autocomplete: 'tel' } })
  })
})

describe('the form mapping', () => {
  const FIELD = '11111111-1111-4111-8111-111111111111'
  it('overrides detection: ignore, notes, a custom field, consent, a contact target', () => {
    const { schema, answers } = ea(
      [
        ['name', 'Ravi'],
        ['ref_code', 'ABC'],
        ['comments', 'Call after 6pm'],
        ['area_sqft', '1200'],
        ['agree', 'on'],
        ['alt', '98765 43210'],
      ],
      {
        mapping: { ref_code: 'ignore', comments: 'notes', area_sqft: `field:${FIELD}`, agree: 'consent', alt: 'phone' },
        consentText: 'I agree to be contacted on WhatsApp',
      },
    )
    expect(isValidSnapshot(schema)).toBe(true)
    expect(answers.ref_code).toBeUndefined()
    const byId = Object.fromEntries(schema.sections.flatMap((s) => s.fields.map((f) => [f.id, { ...f, section: s.id }])))
    expect(byId.comments).toMatchObject({ section: '__notes', type: 'paragraph' })
    expect(byId.area_sqft).toMatchObject({ maps_to: { custom_field_id: FIELD } })
    expect(byId.agree).toMatchObject({ type: 'consent', whatsapp: true, label: 'I agree to be contacted on WhatsApp' })
    expect(answers.agree).toBe(true)
    expect(byId.alt).toMatchObject({ maps_to: 'phone' })
    expect(embedNotes(schema, answers)).toBe('comments: Call after 6pm')
    expect(contactFromAnswers(schema, defaultSettings(), answers, '91')).toMatchObject({
      phone: '+919876543210',
      whatsappConsent: true,
      consentText: 'I agree to be contacted on WhatsApp',
    })
  })

  it('detects a ticked consent box by its name; an unticked one is just a detail', () => {
    expect(ea([['whatsapp_consent', 'yes']]).schema.sections[0].fields[0].type).toBe('consent')
    const no = ea([['consent', 'no']])
    expect(no.schema.sections[0].fields).toEqual([])
  })

  it('lists the fields recent responses carried, for the mapping table', () => {
    const a = ea([
      ['name', 'Ravi'],
      ['turf type', 'Premium'],
    ])
    const b = ea([
      ['name', 'Asha'],
      ['estimate_total', '96000'],
    ])
    expect(detectedFields([a.schema, b.schema, 'garbage'])).toEqual([
      { key: 'name', label: 'name', detected: 'name' },
      { key: 'turf_type', label: 'turf type', detected: 'other' },
      { key: 'estimate_total', label: 'estimate_total', detected: 'other' },
    ])
  })
})

describe('merging a multi-step submission', () => {
  it('keeps earlier fields, takes the latest value per key, and adds new keys', () => {
    const first = ea([
      ['name', 'Ravi'],
      ['area_sqft', '1000'],
    ])
    const merged = mergeEntries(
      entriesFromSnapshot(first.schema, first.answers),
      embedEntries({ fields: [['area_sqft', '1200'], ['phone', '98765 43210'], ['estimate_total', '96000']], hints: {} }),
    )
    const { schema, answers } = embedAnswers(merged)
    expect(answers).toEqual({ name: 'Ravi', area_sqft: '1200', phone: '98765 43210', estimate_total: '96000' })
    expect(schema.sections[0].fields.map((f) => f.maps_to)).toEqual(['name', 'phone'])
  })

  it('round-trips a consent box and never grows past the field cap', () => {
    const first = ea([['agree', 'yes']], { mapping: { agree: 'consent' }, consentText: 'OK to WhatsApp' })
    const back = entriesFromSnapshot(first.schema, first.answers)
    expect(back).toEqual([{ key: 'agree', label: 'agree', value: 'yes' }])
    const many = Array.from({ length: 70 }, (_, i) => ({ key: `k${i}`, label: `k${i}`, value: 'v' }))
    expect(mergeEntries(many.slice(0, 50), many.slice(50))).toHaveLength(60)
  })
})

describe('setup helpers', () => {
  it('warns about selectors that may match more than one form', () => {
    expect(isBroadSelector('form')).toBe(true)
    expect(isBroadSelector('div form')).toBe(true)
    expect(isBroadSelector('')).toBe(true)
    expect(isBroadSelector('#contact-form')).toBe(false)
    expect(isBroadSelector('form.quote')).toBe(false)
    expect(isBroadSelector('form[name=enquiry]')).toBe(false)
  })

  it('builds each mode and platform with the real id', () => {
    const attr = captureSnippet('https://crm.example.com', 'AbCdEfGhIjKl1234', 'attribute')
    expect(attr).toContain('<script src="https://crm.example.com/embed.js" async></script>')
    expect(attr).toContain('<form data-axchat="AbCdEfGhIjKl1234">')
    const next = platformSnippet('nextjs', 'https://crm.example.com', 'AbCdEfGhIjKl1234', 'selector', '#quote')
    expect(next).toContain("import Script from 'next/script'")
    expect(next).toContain('data-form="AbCdEfGhIjKl1234" data-selector="#quote" strategy="afterInteractive"')
    expect(captureSnippet('https://crm.example.com', 'AbCdEfGhIjKl1234', 'selector', '"><img src=x>')).not.toContain('"><img')
  })

  it('test submissions are clearly tests and never carry a phone (no contact is made)', () => {
    for (const preset of ['contact', 'quote', 'other'] as const) {
      const f = testSubmissionFields(preset)
      expect(f.name).toMatch(/test/i)
      expect(f.email).toBe('test@example.com')
      expect(Object.keys(f).some((k) => /phone|mobile|tel/.test(k))).toBe(false)
    }
  })
})
