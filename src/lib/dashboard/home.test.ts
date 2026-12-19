import { describe, expect, it } from 'vitest'

import { metaShare, sumByCurrency } from './home'

describe('metaShare', () => {
  it('is the Meta part of all new leads, rounded', () => {
    expect(metaShare({ metaLeads: 2, formLeads: 1 })).toBe(67)
    expect(metaShare({ metaLeads: 0, formLeads: 4 })).toBe(0)
  })
  it('has no value without leads', () => {
    expect(metaShare({ metaLeads: 0, formLeads: 0 })).toBeNull()
  })
})

describe('sumByCurrency', () => {
  it('adds stages per currency and never mixes them', () => {
    expect(
      sumByCurrency([{ valueByCurrency: { INR: 100, USD: 5 } }, { valueByCurrency: { INR: 50 } }, { valueByCurrency: {} }]),
    ).toEqual({ INR: 150, USD: 5 })
  })
})
