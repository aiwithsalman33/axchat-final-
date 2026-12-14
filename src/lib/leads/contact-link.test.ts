import { describe, expect, it } from 'vitest'
import { makeFakeDb } from '@/lib/meta/testing/fake-db'
import { isPlaceholderName, linkContact } from './contact-link'

describe('isPlaceholderName', () => {
  it('is a missing name or one that is just the phone number', () => {
    expect(isPlaceholderName(null, '+918248647088')).toBe(true)
    expect(isPlaceholderName('  ', '+918248647088')).toBe(true)
    expect(isPlaceholderName('+918248647088', '+918248647088')).toBe(true)
    expect(isPlaceholderName('82486 47088', '+918248647088')).toBe(true)
    expect(isPlaceholderName('Asha Rao', '+918248647088')).toBe(false)
    expect(isPlaceholderName('+14155550100', '+918248647088')).toBe(false)
  })
})

describe('linkContact', () => {
  const contact = (name: string | null) => ({
    id: 'c1',
    account_id: 'A',
    phone: '+918248647088',
    phone_normalized: '918248647088',
    name,
    email: null,
    company: null,
  })

  it('a real name replaces a name that is just the number; a real name is never overwritten', async () => {
    const fake = makeFakeDb({ contacts: [contact('+918248647088')] })
    const details = { fullName: 'Asha Rao', phone: '+918248647088', email: null, company: null }
    expect(await linkContact(fake.db, 'A', 'u1', details)).toEqual({ id: 'c1', created: false })
    expect(fake.tables.contacts[0].name).toBe('Asha Rao')

    await linkContact(fake.db, 'A', 'u1', { ...details, fullName: 'Someone Else' })
    expect(fake.tables.contacts[0].name).toBe('Asha Rao')
  })

  it('a new contact without a name is still named after its number', async () => {
    const fake = makeFakeDb({ contacts: [] })
    await linkContact(fake.db, 'A', 'u1', { fullName: null, phone: '+919000000001', email: null, company: null })
    expect(fake.tables.contacts[0]).toMatchObject({ phone: '+919000000001', name: '+919000000001' })
  })
})
