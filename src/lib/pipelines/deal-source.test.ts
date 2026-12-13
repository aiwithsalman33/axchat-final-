import { describe, expect, it } from 'vitest'
import { dealSource } from './deal-source'

describe('dealSource', () => {
  it('reads the source the database set', () => {
    expect(dealSource({ lead_source: 'meta', lead_id: 'l' })).toBe('meta')
    expect(dealSource({ lead_source: 'website_form', form_id: null, lead_id: 'l' })).toBe('form')
    expect(dealSource({ lead_source: 'manual', lead_id: 'l' })).toBe('other')
  })

  it('falls back to the form and lead links', () => {
    expect(dealSource({ form_id: 'f' })).toBe('form')
    expect(dealSource({ lead_id: 'l' })).toBe('form')
    expect(dealSource({})).toBe('other')
  })
})
