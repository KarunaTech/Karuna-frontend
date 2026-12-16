/** Integer amount in paisa (1 NPR = 100 paisa). Never a float, never rupees. */
export type MoneyPaisa = number;

/** UTC instant as an ISO-8601 string, e.g. `2026-12-07T04:15:00.000Z`. */
export type IsoInstant = string;

/** Calendar date as `YYYY-MM-DD` (AD). Unless stated otherwise it is a Nepal local date. */
export type IsoDate = string;

/** Nepal local wall-clock time as `HH:mm` (24 h, UTC+05:45). */
export type LocalTime = string;

/** A full postal address. */
export interface AddressDto {
  /** Country, e.g. Nepal. */
  country: string;
  /** State or province, e.g. Bagmati Province. */
  state: string;
  /** City or municipality, e.g. Kathmandu. */
  city: string;
  /** Street, tole and ward, e.g. "Maharajgunj Road, Ward 3". */
  street: string;
}

/** A person to contact about a hospital (administrative contact). */
export interface ContactPersonDto {
  /** Full name. */
  name: string;
  /** Mobile or landline number. */
  phone: string;
  /** Email address. */
  email: string;
}

/** The seven positions of the platform (spec §2). A staff user holds positions per hospital. */
export type Position =
  | 'PLATFORM_ADMIN'
  | 'CLIENT_ADMIN'
  | 'DEPT_HEAD'
  | 'RECEPTIONIST'
  | 'DOCTOR'
  | 'PHARMACIST'
  | 'PATIENT';

/** Every position, in display order. */
export const POSITIONS: readonly Position[] = [
  'PLATFORM_ADMIN',
  'CLIENT_ADMIN',
  'DEPT_HEAD',
  'RECEPTIONIST',
  'DOCTOR',
  'PHARMACIST',
  'PATIENT',
];

/** Machine-readable error codes (spec §3). `NOT_IMPLEMENTED` is only produced by the mock backend. */
export type ErrorCode =
  | 'SLOT_TAKEN'
  | 'HOLD_EXPIRED'
  | 'DOCTOR_DOUBLE_BOOKED'
  | 'TENANT_FORBIDDEN'
  | 'PRESCRIPTION_REQUIRED'
  | 'DEVICE_NOT_REGISTERED'
  | 'DEVICE_BLOCKED'
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_IMPLEMENTED';

/** Paging parameters sent as query string on list endpoints. */
export interface PageRequest {
  /** Zero-based page index. */
  page: number;
  /** Page size (max 100). */
  size: number;
  /** Sort expression `field,asc|desc`. */
  sort?: string;
}

/** One page of a list result. */
export interface PageResponse<T> {
  /** Items on this page. */
  items: T[];
  /** Zero-based page index. */
  page: number;
  /** Requested page size. */
  size: number;
  /** Total number of items across all pages. */
  total: number;
}

/** Error body returned with every non-2xx response. */
export interface ApiErrorDto {
  /** HTTP status code. */
  status: number;
  /** Machine-readable code (spec §3). */
  code: ErrorCode;
  /** Human-readable English message. */
  message: string;
  /** Per-field validation messages, keyed by request field name (only for `VALIDATION`). */
  fieldErrors?: Record<string, string>;
}

/** Empty success body for commands with nothing to return. */
export interface OkDto {
  /** Always true. */
  ok: true;
}

/** Name a patient profile has until the patient enters a real one (created by the first OTP login). Resolve names at read time in the backend. */
export const NEW_PATIENT_NAME = 'New patient';
