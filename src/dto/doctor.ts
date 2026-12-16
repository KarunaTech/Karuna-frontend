import type { IsoDate, IsoInstant, LocalTime, MoneyPaisa } from './common';

/** Approval of a doctor at one hospital (spec §3 rule 14, per hospital): DRAFT → PENDING → APPROVED or REJECTED; APPROVED ↔ SUSPENDED. */
export type DoctorApprovalStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

/** Listing tier; only stored in Phase 1, no paid placement. */
export type DoctorTier = 'STANDARD' | 'PREMIUM';

/** How patients book an assignment: fixed time slots or a queue token within a session. */
export type BookingMode = 'SLOT' | 'TOKEN';

/** Day of week, same names as `java.time.DayOfWeek`. */
export type Weekday = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

/** Client admin decision on a doctor at their hospital. */
export type DoctorReviewDecision = 'APPROVE' | 'REJECT' | 'SUSPEND';

/** A doctor's platform-wide profile (one per license number). */
export interface DoctorProfileDto {
  /** Profile id. */
  id: string;
  /** Full name, e.g. "Dr. Sita Sharma". */
  name: string;
  /** Photo URL. */
  photoUrl?: string;
  /** Professional license number (e.g. medical council registration); unique. */
  licenseNumber: string;
  /** Degrees, e.g. "MBBS, MD (Cardiology)". */
  qualifications: string;
  /** Speciality shown in search, e.g. Cardiologist. */
  specialty?: string;
  /** Listing tier. */
  tier: DoctorTier;
  /** End of the premium period (UTC instant). */
  premiumUntil?: IsoInstant;
}

/** Creates a new doctor profile (status `DRAFT`) and an inactive assignment in the department. Profiles are global; the doctor's login is created separately with `hospital.createStaff` (`DOCTOR` position + `doctorProfileId`). */
export interface CreateDoctorProfileRequest {
  /** Full name. */
  name: string;
  /** License number; must not exist yet (use findByLicense + linkExisting otherwise). */
  licenseNumber: string;
  /** Degrees. */
  qualifications: string;
  /** Speciality. */
  specialty?: string;
  /** Photo URL. */
  photoUrl?: string;
}

/** Edits a doctor profile. Changing name, license number, qualifications or photo sends every hospital's `APPROVED` approval back to `PENDING`. */
export interface UpdateDoctorProfileRequest {
  /** Full name. */
  name: string;
  /** License number. */
  licenseNumber: string;
  /** Degrees. */
  qualifications: string;
  /** Speciality. */
  specialty?: string;
  /** Photo URL. */
  photoUrl?: string;
}

/** Links an existing doctor profile to a department (creates an inactive assignment, and a `DRAFT` approval if the doctor has none at this hospital yet). */
export interface LinkDoctorRequest {
  /** Existing doctor profile id (found by license number). */
  doctorProfileId: string;
}

/** A doctor's approval at one hospital. Only a doctor `APPROVED` at a hospital can be booked or given a login there. */
export interface DoctorApprovalDto {
  /** Doctor profile id. */
  doctorProfileId: string;
  /** Hospital id. */
  hospitalId: string;
  /** Approval status at this hospital. */
  status: DoctorApprovalStatus;
  /** Reason given by the client admin on reject or suspend. */
  reviewNote?: string;
}

/** Client admin review of a doctor at their hospital. */
export interface ReviewDoctorRequest {
  /** Approve (a pending or suspended doctor), reject (pending; needs note) or suspend (approved). */
  decision: DoctorReviewDecision;
  /** Reason, required for `REJECT` and `SUSPEND`. */
  note?: string;
}

/** Filters for the client admin's list of the hospital's doctors. */
export interface HospitalDoctorQuery {
  /** Only this approval status. */
  status?: DoctorApprovalStatus;
}

/** A doctor of the hospital as the client admin sees it: profile, approval here, and assignments here. */
export interface HospitalDoctorDto {
  /** The profile. */
  profile: DoctorProfileDto;
  /** Approval at this hospital. */
  approval: DoctorApprovalDto;
  /** Assignments at this hospital, to show which departments the doctor is in. */
  assignments: DoctorAssignmentDto[];
}

/** Platform admin search over all doctor profiles. */
export interface DoctorProfileQuery {
  /** Part of the name, license number or specialty (case-insensitive). */
  q?: string;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}

/** Everything about one doctor across hospitals, for the platform admin. */
export interface DoctorOverviewDto {
  /** The shared profile. */
  profile: DoctorProfileDto;
  /** Approval at each hospital the doctor is assigned to. */
  approvals: DoctorApprovalDto[];
  /** Every assignment (hospital, department, fee, mode, schedule). */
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

/** A doctor in a department: profile, approval at the department's hospital, and the department's assignment. */
export interface DepartmentDoctorDto {
  /** Doctor profile. */
  profile: DoctorProfileDto;
  /** Approval at the department's hospital. */
  approval: DoctorApprovalDto;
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
  /** Whether the assignment is bookable (also needs the doctor `APPROVED` at this hospital). */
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
  /** Hospital the leave applies to (where the client admin added it). */
  hospitalId: string;
  /** Nepal local date of the leave. */
  date: IsoDate;
  /** Reason. */
  reason: string;
}

/** Adds a leave day at the hospital in the path. */
export interface AddLeaveRequest {
  /** Nepal local date. */
  date: IsoDate;
  /** Reason. */
  reason: string;
}
