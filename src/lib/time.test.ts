import { describe, expect, it } from 'vitest';
import { formatBs, formatDateBoth, instantFromNpt, nptDate, nptToday, nptTime } from './time';

describe('time', () => {
  it('converts instants to Nepal date/time', () => {
    expect(nptDate('2026-12-07T18:20:00Z')).toBe('2026-12-08');
    expect(nptTime('2026-12-07T18:20:00Z')).toBe('12:05 AM');
    expect(nptTime('2026-12-08T06:30:00Z')).toBe('12:15 PM');
  });
  it('builds instants from Nepal local time', () => {
    expect(instantFromNpt('2026-12-08', '09:00')).toBe('2026-12-08T03:15:00.000Z');
  });
  it('nptToday uses Nepal offset', () => {
    expect(nptToday(new Date('2026-12-07T18:20:00Z'))).toBe('2026-12-08');
  });
  it('formats BS dates', () => {
    expect(formatBs('2026-12-07')).toBe('2083 Mangsir 21');
    expect(formatBs('2027-04-14')).toMatch(/^2084 Baisakh 1/);
    expect(formatDateBoth('2026-12-07')).toBe('2083 Mangsir 21 (7 Dec 2026)');
  });
});
