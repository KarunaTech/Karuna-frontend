import type { AddressDto, ContactPersonDto, Position } from './common';

/** Kind of facility, by service level. */
export type HospitalType = 'GENERAL' | 'SPECIALTY' | 'SUPER_SPECIALTY' | 'CLINIC' | 'POLYCLINIC' | 'NURSING_HOME';

/** Every hospital type, in display order. */
export const HOSPITAL_TYPES: readonly HospitalType[] = ['GENERAL', 'SPECIALTY', 'SUPER_SPECIALTY', 'CLINIC', 'POLYCLINIC', 'NURSING_HOME'];

/** A hospital (tenant). */
export interface HospitalDto {
  /** Hospital id. */
  id: string;
  /** Short unique code, e.g. `BIR`; used in appointment refs. */
  code: string;
  /** Hospital name. */
  name: string;
  /** Kind of facility. */
  type: HospitalType;
  /** Full address; `address.city` is what patients filter by. */
  address: AddressDto;
  /** Main phone. */
  phone: string;
  /** Main administrative contact person. */
  primaryContact: ContactPersonDto;
  /** Second administrative contact person, when given. */
  secondaryContact?: ContactPersonDto;
  /** Inactive hospitals are hidden from patients and cannot take bookings. */
  active: boolean;
  /** Booking, cancellation and refund settings. */
  settings: HospitalSettingsDto;
}

/** Per-hospital booking rules (spec §3 rules 3 and 6). */
export interface HospitalSettingsDto {
  /** Free cancellation (with refund) is allowed up to this many hours before the start. */
  cancelBeforeHours: number;
  /** Percent (0–100) of the paid amount refunded on a timely cancellation. */
  refundPercent: number;
  /** How long a slot hold lasts, in minutes. Fixed at 5 in Phase 1. */
  slotHoldMinutes: number;
}

/** Creates a hospital together with its first client admin user. */
export interface CreateHospitalRequest {
  /** Short unique code. */
  code: string;
  /** Hospital name. */
  name: string;
  /** Kind of facility. */
  type: HospitalType;
  /** Full address; every part is required. */
  address: AddressDto;
  /** Main phone. */
  phone: string;
  /** Main administrative contact person (name, phone and email required). */
  primaryContact: ContactPersonDto;
  /** Second administrative contact person; optional, but when given name, phone and email are required. */
  secondaryContact?: ContactPersonDto;
  /** Initial settings; defaults are 24 h, 100 %, 5 min. */
  settings?: UpdateHospitalSettingsRequest;
  /** Name of the client admin user to create. */
  adminName: string;
  /** Email of the client admin user to create; it is their login and must not be used yet. */
  adminEmail: string;
}

/** Platform admin edits a hospital's details. The code cannot change. Omitting `secondaryContact` removes it. */
export interface UpdateHospitalRequest {
  /** Hospital name. */
  name: string;
  /** Kind of facility. */
  type: HospitalType;
  /** Full address; every part is required. */
  address: AddressDto;
  /** Main phone. */
  phone: string;
  /** Main administrative contact person (name, phone and email required). */
  primaryContact: ContactPersonDto;
  /** Second administrative contact person; when given, name, phone and email are required. */
  secondaryContact?: ContactPersonDto;
  /** Inactive hospitals are hidden from patients and cannot take bookings. */
  active: boolean;
}

/** Result of creating a hospital. */
export interface CreateHospitalResultDto {
  /** The new hospital. */
  hospital: HospitalDto;
  /** The new client admin. */
  admin: StaffDto;
  /** One-time initial password for the admin; shown once. */
  initialPassword: string;
}

/** Changes the cancellation and refund settings. */
export interface UpdateHospitalSettingsRequest {
  /** Hours before start until which a cancellation is refunded. */
  cancelBeforeHours: number;
  /** Percent (0–100) refunded on a timely cancellation. */
  refundPercent: number;
}

/** A department of a hospital. */
export interface DepartmentDto {
  /** Department id. */
  id: string;
  /** Hospital id. */
  hospitalId: string;
  /** Department name, e.g. Cardiology. */
  name: string;
  /** Staff user who heads the department. */
  headUserId?: string;
}

/** Creates a department. */
export interface CreateDepartmentRequest {
  /** Department name; unique within the hospital. */
  name: string;
}

/** Appoints or changes the department head; the user gets the `DEPT_HEAD` position. */
export interface AppointHeadRequest {
  /** Staff user id of the new head (member of the same hospital). */
  userId: string;
}

/** A reception desk and the departments it serves. */
export interface ReceptionDeskDto {
  /** Desk id. */
  id: string;
  /** Hospital id. */
  hospitalId: string;
  /** Desk name, e.g. "OPD counter 1". */
  name: string;
  /** Departments whose appointments this desk sees and can check in. */
  departmentIds: string[];
}

/** Creates a reception desk with no department links; department heads link their departments afterwards. */
export interface CreateDeskRequest {
  /** Desk name. */
  name: string;
}

/** Renames a reception desk. */
export interface UpdateDeskRequest {
  /** New desk name. */
  name: string;
}

/** Sets the departments a desk serves (department head only). The head may add or remove only departments they head; links to other departments are left unchanged. */
export interface SetDeskDepartmentsRequest {
  /** Full list of department ids served by the desk after the change. */
  departmentIds: string[];
}

/** A staff member of one hospital. */
export interface StaffDto {
  /** User id. */
  id: string;
  /** Hospital id. */
  hospitalId: string;
  /** Display name. */
  name: string;
  /** Positions in this hospital. */
  positions: Position[];
  /** Reception desks the user works at. */
  deskIds: string[];
  /** Inactive staff cannot log in. */
  active: boolean;
  /** Email address; the staff member signs in with it. */
  email: string;
  /** Mobile number. */
  phone?: string;
  /** Home address. */
  address?: AddressDto;
  /** Doctor profile, for users with the `DOCTOR` position. */
  doctorProfileId?: string;
}

/** Creates a staff user in a hospital. For a `DOCTOR` whose profile already has a login, no user is created: the existing login gets a membership in this hospital and `email`, `password` and `address` are ignored (the password is never changed). */
export interface CreateStaffRequest {
  /** Display name. */
  name: string;
  /** Initial password (ignored when attaching an existing doctor login). */
  password: string;
  /** Positions in this hospital (not `PLATFORM_ADMIN` or `PATIENT`). */
  positions: Position[];
  /** Login email; required and unique platform-wide (ignored when attaching an existing doctor login). */
  email: string;
  /** Mobile number. */
  phone?: string;
  /** Home address; every part is required (ignored when attaching an existing doctor login). */
  address: AddressDto;
  /** Reception desks, for receptionists. */
  deskIds?: string[];
  /** Doctor profile this login belongs to; required with the `DOCTOR` position (the only way to create a doctor login). */
  doctorProfileId?: string;
}

/** Result of creating a staff login. */
export interface CreateStaffResultDto {
  /** The staff member in this hospital. */
  staff: StaffDto;
  /** True when a new login was created; false when an existing doctor login was attached to this hospital (its email and password were kept and the request's were ignored). */
  created: boolean;
}

/** Changes a staff member's details, positions or active flag. Name, email, phone and address belong to the login, so they change in every hospital the person works at. */
export interface UpdateStaffRequest {
  /** New display name. */
  name?: string;
  /** New email address (unique platform-wide). */
  email?: string;
  /** New mobile number; an empty string removes it. */
  phone?: string;
  /** New home address; every part is required. */
  address?: AddressDto;
  /** New positions in this hospital. */
  positions?: Position[];
  /** Activates or deactivates the user. */
  active?: boolean;
}

/** Sets the reception desks a receptionist works at (several allowed). */
export interface AssignDesksRequest {
  /** Full list of desk ids after the change. */
  deskIds: string[];
}
