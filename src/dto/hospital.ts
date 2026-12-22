import type { AddressDto, ContactPersonDto, IsoInstant, Position } from './common';
import type { ChooseSubscriptionRequest, HospitalSubscriptionDto } from './subscription';

/** Organization type: the kind of care setting. */
export type HospitalType =
  | 'CLINIC' | 'GENERAL' | 'PRIVATE_PRACTICE' | 'OUTPATIENT_CENTER' | 'SPECIALTY_CENTER'
  | 'SPECIALTY' | 'SUPER_SPECIALTY' | 'POLYCLINIC' | 'NURSING_HOME' | 'OTHER';

/** Every organization type, in display order. */
export const HOSPITAL_TYPES: readonly HospitalType[] = [
  'CLINIC', 'GENERAL', 'PRIVATE_PRACTICE', 'OUTPATIENT_CENTER', 'SPECIALTY_CENTER', 'SPECIALTY', 'SUPER_SPECIALTY', 'POLYCLINIC', 'NURSING_HOME', 'OTHER',
];

/** Who owns the organization. `OTHER` needs `ownershipOther`. */
export type OwnershipType = 'PRIVATE' | 'GOVERNMENT' | 'NONPROFIT' | 'PARTNERSHIP' | 'INDIVIDUAL' | 'OTHER';

/** Every ownership type, in display order. */
export const OWNERSHIP_TYPES: readonly OwnershipType[] = ['PRIVATE', 'GOVERNMENT', 'NONPROFIT', 'PARTNERSHIP', 'INDIVIDUAL', 'OTHER'];

/**
 * The organization profile of a hospital (tenant). Registration and licensing identifiers are not fixed fields: each
 * country's configuration (`CountryConfigDto`, found by `address.country`) lists the fields that apply there and which
 * are required for the ownership and organization type; the values go in `registrations`.
 */
export interface OrganizationProfileDto {
  /** Official registered or legal name, e.g. `ABC Medical Center Pvt. Ltd.`. */
  legalName: string;
  /** Ownership type. */
  ownershipType: OwnershipType;
  /** What the ownership is, when `ownershipType` is `OTHER`, e.g. "Cooperative". */
  ownershipOther?: string;
  /**
   * Registration and licensing values keyed by the country's `RegistrationFieldDto.key`, e.g.
   * `{ companyRegistration: '48215/064/065', panNumber: '301456782' }`. Keys the country does not define are dropped.
   * Entered by the client admin (hospital.updateRegistrations). In hospital.create / update they are optional (format
   * checked only), and left out they stay as they are; the same holds for `website` and `yearEstablished`.
   */
  registrations?: Record<string, string>;
  /** Organization website, e.g. `www.example.com`. */
  website?: string;
  /** Year the organization began operations (1800 to this year). */
  yearEstablished?: number;
}

/** The client admin's registration and licensing details (Settings); replaces all three. */
export interface UpdateRegistrationsRequest {
  /** Values of the address country's registration fields, by key; required ones (after ownership and type exemptions) must be given. */
  registrations: Record<string, string>;
  /** Organization website (optional). */
  website?: string;
  /** Year the organization began operations (optional, 1800 to this year). */
  yearEstablished?: number;
}

/** Languages a contact can be written to in, as ISO 639 codes; labels are `language.<code>`. */
export const CONTACT_LANGUAGES = ['en', 'ne', 'hi', 'bn', 'mai', 'es', 'fr', 'ar', 'zh', 'pt'] as const;
export type ContactLanguage = (typeof CONTACT_LANGUAGES)[number];

/** A way of reaching the primary contact that can be verified. */
export type ContactChannel = 'EMAIL' | 'MOBILE';

/** `UNVERIFIED` (nothing sent) → `PENDING` (a code was sent) → `VERIFIED`. Changing the email or mobile starts over. */
export type ContactVerificationStatus = 'UNVERIFIED' | 'PENDING' | 'VERIFIED';

/** Verification of one channel of the primary contact. */
export interface ContactVerificationDto {
  status: ContactVerificationStatus;
  /** When the last code was sent. */
  sentAt?: IsoInstant;
  /** When the code was confirmed. */
  verifiedAt?: IsoInstant;
  /** User (platform admin) who recorded the verification. */
  verifiedBy?: string;
}

/** A contact person of the organization (primary or secondary), as entered by the platform admin. */
export interface OrganizationContactRequest {
  firstName: string;
  middleName?: string;
  lastName: string;
  /** Role in the organization, e.g. Owner, Hospital director, Medical director, Practice manager, IT administrator. */
  designation: string;
  /** Email address; the primary contact's must be verified before the hospital is activated. */
  email: string;
  /** Country dialing code, stored apart from the number, e.g. `+977`. Defaults to the address country's code. */
  dialCode?: string;
  /** Mobile number without the dialing code, digits only, e.g. `9851012345`. */
  mobile: string;
  /** Preferred communication language; defaults to the address country's `defaultLanguage`. */
  preferredLanguage?: ContactLanguage;
}

/** A contact as stored, with dialing code and language filled in and the verification record. */
export interface OrganizationContactDto extends OrganizationContactRequest {
  dialCode: string;
  preferredLanguage: ContactLanguage;
  verification: { email: ContactVerificationDto; mobile: ContactVerificationDto };
}

/** Which contact person of the organization. */
export type ContactRole = 'PRIMARY' | 'SECONDARY';

/** Sends a verification code to a contact by email or SMS. */
export interface SendContactCodeRequest {
  /** Default `PRIMARY`. */
  contact?: ContactRole;
  channel: ContactChannel;
}

/** A code was sent; it is valid until `expiresAt` and allows 5 tries. */
export interface ContactCodeSentDto {
  contact: ContactRole;
  channel: ContactChannel;
  /** Where it went: the email address or the full mobile number. */
  sentTo: string;
  expiresAt: IsoInstant;
}

/** Confirms a code a contact received. */
export interface VerifyContactRequest {
  /** Default `PRIMARY`. */
  contact?: ContactRole;
  channel: ContactChannel;
  /** The 6-digit code. */
  code: string;
}

/** A hospital (tenant). */
export interface HospitalDto extends OrganizationProfileDto {
  /** Hospital id. */
  id: string;
  /** Short unique code, e.g. `BIR`; used in appointment refs. */
  code: string;
  /** Display name: the name shown in the Karuna user interface. */
  name: string;
  /** Organization type. */
  type: HospitalType;
  /** Full address; `address.city` is what patients filter by. */
  address: AddressDto;
  /** Business phone, e.g. `01-4412345`. */
  phone: string;
  /** Business email, when given. */
  businessEmail?: string;
  /** IANA time-zone identifier, e.g. `Asia/Kathmandu`. */
  timeZone: string;
  /** Primary contact of the organization, with verification status. */
  primaryContact: OrganizationContactDto;
  /** Secondary contact, when given; same details and verification as the primary. */
  secondaryContact?: OrganizationContactDto;
  /** Inactive hospitals are hidden from patients and cannot take bookings. New hospitals start inactive. */
  active: boolean;
  /** When it was last deactivated (cleared on activation). */
  deactivatedAt?: IsoInstant;
  /** The reason given when it was deactivated, if any. */
  deactivationReason?: string;
  /** When the hospital first went live: on the primary contact's email verification, or when first set active. */
  activatedAt?: IsoInstant;
  /** Current subscription: a free trial or a paid period of a plan. The days left are counted from today to `endsOn`. */
  subscription?: HospitalSubscriptionDto;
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
export interface CreateHospitalRequest extends OrganizationProfileDto {
  /** Short unique code. */
  code: string;
  /** Display name: the name shown in the Karuna user interface. */
  name: string;
  /** Organization type. */
  type: HospitalType;
  /** Address; which of state, district and postal code are required follows the country's `address` rules. */
  address: AddressDto;
  /** Business phone (required). */
  phone: string;
  /** Business email (optional). */
  businessEmail?: string;
  /** IANA time-zone identifier (required), e.g. `Asia/Kathmandu`, `America/Chicago`. */
  timeZone: string;
  /** Primary contact: first and last name, designation, email, mobile required; dialing code and language default from the country. */
  primaryContact: OrganizationContactRequest;
  /** Secondary contact; optional, but when given the same fields as the primary are required. */
  secondaryContact?: OrganizationContactRequest;
  /** Initial settings; defaults are 24 h, 100 %, 5 min. */
  settings?: UpdateHospitalSettingsRequest;
  /** The first subscription: the plan's free trial or a paid period, from the chosen start date. */
  subscription: ChooseSubscriptionRequest;
  /**
   * The client admin user to create, with the same fields as the primary contact (all required as there): the full
   * name becomes the user's name, the email their login (must not be used yet), dialing code and mobile their phone.
   * Send this or `adminName` and `adminEmail`.
   */
  admin?: OrganizationContactRequest;
  /** Name of the client admin user to create; ignored when `admin` is sent. */
  adminName?: string;
  /** Email of the client admin user to create; it is their login and must not be used yet. Ignored when `admin` is sent. */
  adminEmail?: string;
}

/** Platform admin edits a hospital's details. The code cannot change. Omitting `secondaryContact` (or an optional profile field) removes it. */
export interface UpdateHospitalRequest extends OrganizationProfileDto {
  /** Display name: the name shown in the Karuna user interface. */
  name: string;
  /** Organization type. */
  type: HospitalType;
  /** Address; which of state, district and postal code are required follows the country's `address` rules. */
  address: AddressDto;
  /** Business phone (required). */
  phone: string;
  /** Business email (optional). */
  businessEmail?: string;
  /** IANA time-zone identifier (required), e.g. `Asia/Kathmandu`, `America/Chicago`. */
  timeZone: string;
  /** Primary contact: first and last name, designation, email, mobile required; dialing code and language default from the country. */
  primaryContact: OrganizationContactRequest;
  /** Secondary contact; when given, the same fields as the primary are required. A changed email or mobile is verified again. */
  secondaryContact?: OrganizationContactRequest;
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

/** Creates a reception desk with no department links; the client admin links departments afterwards. */
export interface CreateDeskRequest {
  /** Desk name. */
  name: string;
}

/** Renames a reception desk. */
export interface UpdateDeskRequest {
  /** New desk name. */
  name: string;
}

/** Sets the departments a desk serves (client admin). Replaces the full list. */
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
  /** Role in the organization, when known, e.g. Hospital director (set for a client admin created with `admin`). */
  designation?: string;
  /** Preferred communication language, when known. */
  preferredLanguage?: ContactLanguage;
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
