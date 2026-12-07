// Weekly schedule rules shared by the mock handlers (and later booking): which sessions a doctor holds on a Nepal date.
import type { DoctorAssignmentDto, DoctorLeaveDto, ScheduleSessionDto } from '../dto';
import { nptWeekday } from '../lib/time';

/**
 * The sessions of `assignment` on the Nepal calendar date `nptDate` (`YYYY-MM-DD`).
 * Empty when the assignment is inactive, the weekday has no sessions, or the doctor is on leave that
 * date at the assignment's hospital (`leaves` are the doctor's leave rows; other doctors' rows are ignored).
 */
export function sessionsOn(assignment: DoctorAssignmentDto, nptDate: string, leaves: DoctorLeaveDto[] = []): ScheduleSessionDto[] {
  if (!assignment.active) return [];
  const onLeave = leaves.some((l) => l.doctorProfileId === assignment.doctorProfileId && l.hospitalId === assignment.hospitalId && l.date === nptDate);
  if (onLeave) return [];
  const weekday = nptWeekday(nptDate);
  const day = assignment.schedule.days.find((d) => d.weekday === weekday);
  return day ? day.sessions.map((s) => ({ ...s })) : [];
}
