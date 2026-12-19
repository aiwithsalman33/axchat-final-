import { describe, expect, it } from 'vitest'

import { campaignTimes, parseRepeatAudience } from './broadcast-repeat'

describe('parseRepeatAudience', () => {
  it('reads each saved audience type', () => {
    expect(parseRepeatAudience({ type: 'all' })).toEqual({ type: 'all', excludeTagIds: undefined })
    expect(parseRepeatAudience({ type: 'tags', tagIds: ['a', 1], excludeTagIds: ['b'] })).toEqual({
      type: 'tags',
      tagIds: ['a'],
      excludeTagIds: ['b'],
    })
    expect(
      parseRepeatAudience({ type: 'custom_field', customField: { fieldId: 'f', operator: 'contains', value: 'x' } }),
    ).toMatchObject({ customField: { fieldId: 'f', operator: 'contains', value: 'x' } })
  })
  it('rejects anything it cannot use, so the wizard never widens an audience', () => {
    expect(parseRepeatAudience(null)).toBeNull()
    expect(parseRepeatAudience({ type: 'tags', tagIds: [] })).toBeNull()
    expect(parseRepeatAudience({ type: 'custom_field', customField: {} })).toBeNull()
    expect(parseRepeatAudience({ type: 'other' })).toBeNull()
  })
})

describe('campaignTimes', () => {
  it('spans the first and last send', () => {
    expect(
      campaignTimes([
        { status: 'read', sent_at: '2026-12-18T19:01:05Z' },
        { status: 'sent', sent_at: '2026-12-18T19:01:00Z' },
        { status: 'failed' },
      ]),
    ).toEqual({ startedAt: '2026-12-18T19:01:00Z', completedAt: '2026-12-18T19:01:05Z', left: 0 })
  })
  it('is not complete while someone is pending', () => {
    expect(campaignTimes([{ status: 'sent', sent_at: '2026-12-18T19:01:00Z' }, { status: 'pending' }])).toMatchObject({
      completedAt: null,
      left: 1,
    })
    expect(campaignTimes([])).toEqual({ startedAt: null, completedAt: null, left: 0 })
  })
})
