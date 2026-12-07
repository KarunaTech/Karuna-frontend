import type { IsoDate, IsoInstant, LocalTime, MoneyPaisa } from './common';

/** Doctor profile status flow (spec §3 rule 14). */
export type DoctorProfileStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

/** Listing tier; only stored in Phase 1, no paid placement. */
export type DoctorTier = 'STANDARD' | 'PREMIUM';

/** How patients book an assignment: fixed time slots or a queue token within a session. */
export type BookingMode = 'SLOT' | 'TOKEN';

/** Day of week, same names as `java.time.DayOfWeek`. */
export type Weekday = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

/** Platform admin decision on a doctor profile. */
export type DoctorReviewDecision = 'APPROVE' | 'REJECT' | 'SUSPEND';

/** A doctor's platform-wide profile (one per NMC number). */
export interface DoctorProfileDto {
  /** Profile id. */
  id: string;
  /** Full name, e.g. "Dr. Sita Sharma". */
  name: string;
  /** Photo URL. */
  photoUrl?: string;
  /** Nepal Medical Council registration number; unique. */
  nmcNumber: string;
  /** Degrees, e.g. "MBBS, MD (Cardiology)". */
  qualifications: string;
  /** Speciality shown in search, e.g. Cardiologist. */
  specialty?: string;
  /** Review status; only `APPROVED` profiles are searchable and bookable. */
  status: DoctorProfileStatus;
  /** Reason given by the platform admin on reject or suspend. */
  reviewNote?: string;
  /** Listing tier. */
  tier: DoctorTier;
  /** End of the premium period (UTC instant). */
  premiumUntil?: IsoInstant;
}

/** Creates a new doctor profile (status `DRAFT`) and an inactive assignment in the department. */
export interface CreateDoctorProfileRequest {
  /** Full name. */
  name: string;
  /** NMC number; must not exist yet (use findByNmc + linkExisting otherwise). */
  nmcNumber: string;
  /** Degrees. */
  qualifications: string;
  /** Speciality. */
  specialty?: string;
  /** Photo URL. */
  photoUrl?: string;
  /** Username for the doctor's staff login; creates a `DOCTOR` user in this hospital when set. */
  username?: string;
  /** Initial password for that login. */
  password?: string;
}

/** Edits a doctor profile. Changing name, NMC number, qualifications or photo sends an approved profile back to `PENDING`. */
export interface UpdateDoctorProfileRequest {
  /** Full name. */
  name: string;
  /** NMC number. */
  nmcNumber: string;
  /** Degrees. */
  qualifications: string;
  /** Speciality. */
  specialty?: string;
  /** Photo URL. */
  photoUrl?: string;
}

/** Links an existing approved doctor profile to a department (creates an inactive assignment). */
export interface LinkDoctorRequest {
  /** Existing doctor profile id (found by NMC number). */
  doctorProfileId: string;
}

/** Platform admin review of a doctor profile. */
export interface ReviewDoctorRequest {
  /** Approve, reject (needs note) or suspend an approved profile. */
  decision: DoctorReviewDecision;
  /** Reason, required for `REJECT` and `SUSPEND`. */
  note?: string;
}

/** A profile waiting in the approval queue, with where it is assigned. */
export interface DoctorReviewItemDto {
  /** The profile (status `PENDING`). */
  profile: DoctorProfileDto;
  /** Its assignments, to show which hospitals and departments submitted it. */
  assignments: DoctorAssignmentDto[];
}

/** A doctor working in one department of one hospital, with fee, mode and weekly schedule. */
export interface DoctorAssignmentDto {
  /** Assignment id. */
  id: string;
  /** Doctor profile id. */
  doctorProfileId: string;
  /** Hospital id. */
  hospitalId: string;
  /** Department id. */
  departmentId: string;
  /** Consultation fee in paisa. */
  feePaisa: MoneyPaisa;
  /** Booking mode. */
  mode: BookingMode;
  /** Weekly working sessions. */
  schedule: WeeklyScheduleDto;
  /** Inactive assignments cannot be booked. */
  active: boolean;
}

/** A doctor in a department: profile plus the department's assignment. */
export interface DepartmentDoctorDto {
  /** Doctor profile. */
  profile: DoctorProfileDto;
  /** Assignment in this department. */
  assignment: DoctorAssignmentDto;
}

/** Creates or replaces the doctor's assignment in a department. Fee and schedule changes go live at once. */
export interface UpsertAssignmentRequest {
  /** Consultation fee in paisa. */
  feePaisa: MoneyPaisa;
  /** Booking mode. */
  mode: BookingMode;
  /** Weekly working sessions. */
  schedule: WeeklyScheduleDto;
  /** Whether the assignment is bookable (needs an `APPROVED` profile). */
  active: boolean;
}

/** Weekly working pattern; times are Nepal local `HH:mm`. */
export interface WeeklyScheduleDto {
  /** Working days; days not listed are off. */
  days: ScheduleDayDto[];
}

/** Sessions on one weekday. */
export interface ScheduleDayDto {
  /** Day of week. */
  weekday: Weekday;
  /** Sessions on that day. */
  sessions: ScheduleSessionDto[];
}

/** One working session, e.g. 09:00–13:00. */
export interface ScheduleSessionDto {
  /** Start, Nepal local `HH:mm`. */
  start: LocalTime;
  /** End, Nepal local `HH:mm`. */
  end: LocalTime;
  /** Slot length in minutes (`SLOT` mode). */
  slotMinutes?: number;
  /** Maximum tokens in the session (`TOKEN` mode). */
  tokenLimit?: number;
}

/** A day the doctor does not work at a hospital. */
export interface DoctorLeaveDto {
  /** Leave id. */
  id: string;
  /** Doctor profile id. */
  doctorProfileId: string;
  /** Hospital the leave applies to (the head's hospital). */
  hospitalId: string;
  /** Nepal local date of the leave. */
  date: IsoDate;
  /** Reason. */
  reason: string;
}

/** Adds a leave day. */
export interface AddLeaveRequest {
  /** Hospital the leave applies to. */
  hospitalId: string;
  /** Nepal local date. */
  date: IsoDate;
  /** Reason. */
  reason: string;
}
