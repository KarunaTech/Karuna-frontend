// In-browser database of the mock backend: one array per entity, persisted as JSON in localStorage
// (key `MOCK_DB_KEY`). Node (Vitest) falls back to memory. `withDb` re-reads the store on every call, so two
// tabs stay consistent; every read hands out a fresh copy, so a failed handler never leaves partial writes.
import type {
  AddressDto,
  AppointmentDto,
  AuditLogDto,
  ClinicalNoteDto,
  ConsentDto,
  DepartmentDto,
  DeviceChangeRequestDto,
  DeviceDto,
  DiagnosisDto,
  DoctorAssignmentDto,
  DoctorLeaveDto,
  DoctorApprovalDto,
  DoctorProfileDto,
  HospitalDto,
  InvoiceDto,
  IsoInstant,
  LabOrderDto,
  LabTestDto,
  MedicineDto,
  MedicineOrderDto,
  NotificationDto,
  PatientDto,
  PaymentDto,
  PrescriptionDto,
  ReceptionDeskDto,
  RefundDto,
  Position,
  SlotHoldDto,
  StaffMembershipDto,
  StockBatchDto,
  StockMovementDto,
  UserKind,
  VisitDto,
  VitalsDto,
} from '../dto';
import { getDeviceId } from '../lib/device';
import { MOCK_DB_KEY } from '../api/reset';
import { buildSeed } from './seed';

declare global {
  // Tests and the smoke script control mock time by setting this (rule R2).
  // eslint-disable-next-line no-var
  var __karunNow: (() => Date) | undefined;
}

/** The mock clock. */
export function mockNow(): Date {
  return globalThis.__karunNow?.() ?? new Date();
}

export const DB_KEY = MOCK_DB_KEY;

export { getDeviceId };

/** A login account (staff or patient); the password stays inside the mock and is never put in a DTO. */
export interface MockUser {
  id: string;
  name: string;
  /** Plain text on purpose: this is a demo backend. */
  password?: string;
  phone?: string;
  /** Staff login (lower case, unique among staff); optional for patients. */
  email?: string;
  /** Staff home address. */
  address?: AddressDto;
  kind: UserKind;
  /** Positions not tied to a hospital: `PLATFORM_ADMIN`, `PATIENT`. */
  globalPositions: Position[];
  active: boolean;
}

/** One staff user's positions in one hospital. */
export interface MockMembership extends StaffMembershipDto {
  userId: string;
  /** False once the client admin deactivated this user here; absent means active. Per hospital, so other memberships are unaffected. */
  active?: boolean;
}

export function membershipActive(m: { active?: boolean }): boolean {
  return m.active !== false;
}

export interface MockSession {
  token: string;
  userId: string;
  /** Device the staff session was opened on (bound to it); absent for patients. */
  deviceId?: string;
  activeHospitalId?: string;
  createdAt: IsoInstant;
}

export interface MockHold extends SlotHoldDto {
  patientId: string;
  hospitalId: string;
  createdBy: string;
}

export interface MockOtp {
  phone: string;
  code: string;
  expiresAt: IsoInstant;
}

export interface MockLabTest extends LabTestDto {
  hospitalId: string;
}

/** Stored without the display names; handlers add them on the way out. */
export type MockDevice = Omit<DeviceDto, 'users'>;
export type MockDeviceChange = Omit<DeviceChangeRequestDto, 'userName'>;

export interface MockDb {
  hospitals: HospitalDto[];
  departments: DepartmentDto[];
  desks: ReceptionDeskDto[];
  users: MockUser[];
  memberships: MockMembership[];
  doctorProfiles: DoctorProfileDto[];
  /** Per-hospital approval of each doctor. */
  doctorApprovals: DoctorApprovalDto[];
  assignments: DoctorAssignmentDto[];
  leaves: DoctorLeaveDto[];
  patients: PatientDto[];
  appointments: AppointmentDto[];
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  refunds: RefundDto[];
  visits: VisitDto[];
  vitals: VitalsDto[];
  notes: ClinicalNoteDto[];
  diagnoses: DiagnosisDto[];
  prescriptions: PrescriptionDto[];
  labOrders: LabOrderDto[];
  consents: ConsentDto[];
  medicines: MedicineDto[];
  batches: StockBatchDto[];
  movements: StockMovementDto[];
  medicineOrders: MedicineOrderDto[];
  labTests: MockLabTest[];
  notifications: NotificationDto[];
  auditLogs: AuditLogDto[];
  devices: MockDevice[];
  deviceChangeRequests: MockDeviceChange[];
  sessions: MockSession[];
  holds: MockHold[];
  otps: MockOtp[];
}

// ---- storage ----

const memory = new Map<string, string>();

function storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // access denied (privacy mode): fall back to memory
  }
  return {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => void memory.set(k, v),
    removeItem: (k) => void memory.delete(k),
  };
}

let counter = 0;

/** Short unique id with a readable prefix, e.g. `appt_lq3k9x2a1`. */
export function uid(prefix: string): string {
  counter = (counter + 1) % 1296;
  const rand = Math.floor(Math.random() * 46656).toString(36).padStart(3, '0');
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36).padStart(2, '0')}${rand}`;
}

/** Opaque session token. */
export function newToken(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return `${c.randomUUID()}${c.randomUUID()}`.replace(/-/g, '');
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join('');
}

/** Reads the database (seeding it on first run). Always a fresh copy: mutate it freely, call `saveDb` to keep. */
export function loadDb(): MockDb {
  const raw = storage().getItem(DB_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as MockDb;
    } catch {
      // corrupt: reseed below
    }
  }
  dropLegacyDbs();
  const db = buildSeed(mockNow(), getDeviceId());
  saveDb(db);
  return JSON.parse(JSON.stringify(db)) as MockDb;
}

/** Databases stored under older keys (older data shapes); removed so they do not fill the browser's storage. */
const LEGACY_DB_KEYS = ['karun_db_v1', 'karun_db_v2'];

function dropLegacyDbs(): void {
  for (const key of LEGACY_DB_KEYS) {
    try {
      storage().removeItem(key);
    } catch {
      // nothing to clean
    }
  }
}

export function saveDb(db: MockDb): void {
  storage().setItem(DB_KEY, JSON.stringify(db));
}

/** Wipes the database; the next `loadDb` reseeds (the device id of this browser is kept). */
export function resetDb(): void {
  storage().removeItem(DB_KEY);
}

/** Throw this from inside `withDb` to keep the writes made so far and still fail the call (audited refusals). */
export class CommitThenThrow {
  constructor(readonly error: unknown) {}
}

/** Re-reads the store, runs `fn` and saves. If `fn` throws nothing is saved (except via `CommitThenThrow`). */
export function withDb<T>(fn: (db: MockDb) => T): T {
  const db = loadDb();
  let result: T;
  try {
    result = fn(db);
  } catch (e) {
    if (e instanceof CommitThenThrow) {
      saveDb(db);
      throw e.error;
    }
    throw e;
  }
  saveDb(db);
  return result;
}
