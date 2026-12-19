import { describe, expect, it } from 'vitest'

import { daysAgo } from './calendar-day'

describe('daysAgo', () => {
  it('counts calendar days, not 24-hour periods', () => {
    expect(daysAgo(new Date(2026, 11, 18, 23, 59), new Date(2026, 11, 19, 0, 1))).toBe(1)
    expect(daysAgo(new Date(2026, 11, 19, 0, 1), new Date(2026, 11, 19, 23, 59))).toBe(0)
    expect(daysAgo(new Date(2026, 1, 28, 12), new Date(2026, 2, 1, 12))).toBe(1)
  })
})
