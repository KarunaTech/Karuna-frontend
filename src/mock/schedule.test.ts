import { describe, expect, it } from 'vitest';
import type { DoctorAssignmentDto, DoctorLeaveDto } from '../dto';
import { nptWeekday } from '../lib/time';
import { sessionsOn } from './schedule';

const assignment = (over: Partial<DoctorAssignmentDto> = {}): DoctorAssignmentDto => ({
  id: 'as1',
  doctorProfileId: 'dp1',
  hospitalId: 'h1',
  departmentId: 'd1',
  feePaisa: 50000,
  mode: 'SLOT',
  active: true,
  schedule: {
    days: [
      { weekday: 'SUNDAY', sessions: [{ start: '09:00', end: '12:00', slotMinutes: 15 }] },
      { weekday: 'MONDAY', sessions: [{ start: '09:00', end: '12:00', slotMinutes: 15 }, { start: '14:00', end: '16:00', slotMinutes: 15 }] },
    ],
  },
  ...over,
});

// 2026-12-06 is a Sunday, 2026-12-05 a Saturday (Nepal's weekly holiday).
describe('nptWeekday', () => {
  it('reads the weekday from the Nepal date string', () => {
    expect(nptWeekday('2026-12-05')).toBe('SATURDAY');
    expect(nptWeekday('2026-12-06')).toBe('SUNDAY');
    expect(nptWeekday('2026-12-07')).toBe('MONDAY');
    expect(nptWeekday('2024-02-29')).toBe('THURSDAY');
  });
});

describe('sessionsOn', () => {
  it('returns the sessions of that weekday', () => {
    expect(sessionsOn(assignment(), '2026-12-06')).toEqual([{ start: '09:00', end: '12:00', slotMinutes: 15 }]);
    expect(sessionsOn(assignment(), '2026-12-07')).toHaveLength(2);
  });

  it('returns nothing on Saturday and other days without sessions', () => {
    expect(sessionsOn(assignment(), '2026-12-05')).toEqual([]);
    expect(sessionsOn(assignment(), '2026-12-08')).toEqual([]);
  });

  it('returns nothing for an inactive assignment', () => {
    expect(sessionsOn(assignment({ active: false }), '2026-12-06')).toEqual([]);
  });

  it('returns nothing when the doctor is on leave that date at that hospital', () => {
    const leave = (over: Partial<DoctorLeaveDto>): DoctorLeaveDto => ({ id: 'l1', doctorProfileId: 'dp1', hospitalId: 'h1', date: '2026-12-06', reason: 'Conference', ...over });
    expect(sessionsOn(assignment(), '2026-12-06', [leave({})])).toEqual([]);
    // leave elsewhere, on another day or of another doctor does not matter
    expect(sessionsOn(assignment(), '2026-12-06', [leave({ hospitalId: 'h2' })])).toHaveLength(1);
    expect(sessionsOn(assignment(), '2026-12-06', [leave({ date: '2026-12-07' })])).toHaveLength(1);
    expect(sessionsOn(assignment(), '2026-12-06', [leave({ doctorProfileId: 'dp2' })])).toHaveLength(1);
  });

  it('does not depend on the browser timezone and returns copies', () => {
    const a = assignment();
    const s = sessionsOn(a, '2026-12-06');
    s[0].start = '00:00';
    expect(a.schedule.days[0].sessions[0].start).toBe('09:00');
  });
});
