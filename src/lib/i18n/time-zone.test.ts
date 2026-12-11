import { describe, expect, it } from 'vitest';

import { defaultTimeZone, FALLBACK_TIME_ZONE, isValidTimeZone } from './time-zone';

describe('time zones', () => {
  it('knows real IANA zones and refuses junk', () => {
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone(undefined)).toBe(false);
  });

  it('defaults to India time, never the server zone', () => {
    expect(FALLBACK_TIME_ZONE).toBe('Asia/Kolkata');
    expect(defaultTimeZone({})).toBe('Asia/Kolkata');
    expect(defaultTimeZone({ NEXT_PUBLIC_APP_TIME_ZONE: 'not a zone' })).toBe('Asia/Kolkata');
    expect(defaultTimeZone({ NEXT_PUBLIC_APP_TIME_ZONE: ' Europe/London ' })).toBe('Europe/London');
  });

  it('shows a 07:10 UTC submission as 12:40 in India', () => {
    const at = new Date('2026-12-11T07:10:00Z');
    const shown = new Intl.DateTimeFormat('en-US', {
      timeZone: defaultTimeZone({}),
      hour: 'numeric',
      minute: '2-digit',
    }).format(at);
    expect(shown).toBe('12:40 PM');
  });
});
