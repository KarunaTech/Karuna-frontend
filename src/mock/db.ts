// In-browser database of the mock backend: one array per entity, persisted as JSON in localStorage
// (key `MOCK_DB_KEY`). Node (Vitest) falls back to memory. `withDb` re-reads the store on every call, so two
// tabs stay consistent; every read hands out a fresh copy, so a failed handler never leaves partial writes.
import type {
  ContactChannel,
  ContactLanguage,
  ContactRole,
  CountryConfigDto,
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
  PartnerRequestDto,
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
import { buildCountryConfigs } from './seed/countries';
import { seedDistrictOf, seedPrimaryContact, seedSecondaryContact } from './seed/org';
import { PLAN_MODULES } from '../dto';
import { buildPlans, seedSubscription, type MockPlan } from './seed/plans';
import { buildPartnerRequests } from './seed/partners';
import { contactName, phoneDigits, splitName, splitPhone } from '../lib/contact';
import { GENERIC_ADDRESS, findCountry, prefillRegistrations } from '../lib/orgRules';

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
  /** Role in the organization (client admins created with the full admin details). */
  designation?: string;
  preferredLanguage?: ContactLanguage;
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

/** A verification code sent to a hospital's primary contact. */
export interface MockContactCode {
  hospitalId: string;
  /** Which contact; absent in codes stored before secondary contacts were verified (= PRIMARY). */
  contact?: ContactRole;
  channel: ContactChannel;
  /** Where it was sent; a code is void once the email or mobile changes. */
  sentTo: string;
  code: string;
  expiresAt: IsoInstant;
  attempts: number;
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
/** Stored without the reviewer's display name; handlers add it on the way out. */
export type MockPartnerRequest = Omit<PartnerRequestDto, 'reviewedByName'>;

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
  /** Onboarding requests of hospitals and clinics that want to join. */
  partnerRequests: MockPartnerRequest[];
  /** Registration rules per country (`DEFAULT` for the rest), kept by the platform admin. */
  countryConfigs: CountryConfigDto[];
  /** Subscription plans the platform admin offers. */
  subscriptionPlans: MockPlan[];
  /** Open verification codes of hospital contacts. */
  contactCodes: MockContactCode[];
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

/** Adds collections introduced after a browser's database was seeded, so stored demo data keeps working. */
function upgrade(db: MockDb): MockDb {
  db.partnerRequests ??= buildPartnerRequests(mockNow(), db.users.find((u) => u.globalPositions.includes('PLATFORM_ADMIN'))?.id);
  db.countryConfigs ??= buildCountryConfigs(mockNow());
  db.subscriptionPlans ??= buildPlans(mockNow());
  // Plans saved before setting, modules, limits and trials: the demo plan's values, else both settings and every module.
  const demoPlans = buildPlans(mockNow());
  for (const p of db.subscriptionPlans) {
    // Saved before the partner page setting: the demo plans were on that page, others were not.
    p.showOnPartnerPage ??= demoPlans.some((d) => d.id === p.id);
    if (p.careSetting) continue;
    const demo = demoPlans.find((d) => d.id === p.id);
    Object.assign(p, demo
      ? { careSetting: demo.careSetting, modules: demo.modules, facilityLimit: demo.facilityLimit, providerLimit: demo.providerLimit, trialDays: demo.trialDays }
      : { careSetting: 'BOTH', modules: [...PLAN_MODULES] });
    for (const k of ['facilityLimit', 'providerLimit', 'trialDays'] as const) if (p[k] === undefined) delete p[k];
  }
  db.contactCodes ??= [];
  // Country configurations saved before dialing codes and languages: take the seed's, else none / English.
  const seeded = buildCountryConfigs(mockNow());
  for (const c of db.countryConfigs) {
    const s = seeded.find((x) => x.code === c.code);
    c.dialCode ??= s?.dialCode ?? '';
    c.defaultLanguage ??= s?.defaultLanguage ?? 'en';
    // Saved before address rules and time zones: the seed's, else generic (state required if it was).
    const old = c as typeof c & { stateRequired?: boolean };
    if (!c.address) c.address = s?.address ?? { ...GENERIC_ADDRESS, state: old.stateRequired ? 'REQUIRED' : 'OPTIONAL' };
    c.timeZones ??= s?.timeZones ?? [];
    delete old.stateRequired;
  }
  // Hospitals saved before the organization profile existed: legal name = display name, ownership private. Their
  // earlier fixed identifiers move to the country's fields of the same kind.
  for (const h of db.hospitals) {
    // Saved before subscription plans: the demo plan and spread for demo hospitals, otherwise Standard for a year.
    h.subscription ??= seedSubscription(h.code, db.subscriptionPlans, mockNow());
    // Saved before trial and paid subscriptions were separate: a paid period (an old trial prefix is dropped).
    if (h.subscription.trial === undefined) {
      h.subscription.trial = false;
      delete (h.subscription as { trialEndsOn?: string }).trialEndsOn;
    }
    // Saved before billing frequency: monthly.
    if (!h.subscription.trial) h.subscription.billingFrequency ??= 'MONTHLY';
    delete (h as { subscriptionEndsOn?: string }).subscriptionEndsOn;
    h.legalName ??= h.name;
    h.ownershipType ??= 'PRIVATE';
    if (!h.registrations) {
      const old = h as typeof h & { registrationNumber?: string; licenseNumber?: string; taxId?: string };
      h.registrations = prefillRegistrations(findCountry(db.countryConfigs, h.address.country), {
        LEGAL_ENTITY: old.registrationNumber, TAX: old.taxId, HEALTHCARE_LICENSE: old.licenseNumber,
      });
      delete old.registrationNumber;
      delete old.licenseNumber;
      delete old.taxId;
    }
    // A primary contact saved as { name, phone, email }: name split, phone as mobile, nothing verified yet.
    const pc = h.primaryContact as typeof h.primaryContact & { name?: string; phone?: string };
    if (pc.name !== undefined && pc.firstName === undefined) {
      const country = findCountry(db.countryConfigs, h.address.country);
      const { name, phone, ...rest } = pc;
      h.primaryContact = seedPrimaryContact(h.code, name, rest.email) ?? {
        ...rest, ...splitName(name), designation: '', ...splitPhone(phone ?? '', country.dialCode),
        preferredLanguage: country.defaultLanguage,
        verification: { email: { status: 'UNVERIFIED' }, mobile: { status: 'UNVERIFIED' } },
      };
    }
    // A demo hospital converted without a designation gets its seed designation, mobile and verification (keeping name and email).
    if (!h.primaryContact.designation) {
      const seededContact = seedPrimaryContact(h.code, contactName(h.primaryContact), h.primaryContact.email);
      if (seededContact) h.primaryContact = seededContact;
    }
    if (h.active && !h.activatedAt) h.activatedAt = mockNow().toISOString();
    // Saved before time zones and districts: the country's first zone (else Kathmandu); demo cities get their district.
    h.timeZone ??= findCountry(db.countryConfigs, h.address.country).timeZones[0] ?? 'Asia/Kathmandu';
    if (!h.address.district) {
      const district = seedDistrictOf(h.address.city);
      if (district) h.address.district = district;
    }
    // A secondary contact saved as { name, phone, email }: the demo one from the seed, others split and unverified.
    const sc = h.secondaryContact as (typeof h.secondaryContact & { name?: string; phone?: string }) | undefined;
    if (sc && sc.name !== undefined && sc.firstName === undefined) {
      const country = findCountry(db.countryConfigs, h.address.country);
      const { name, phone, ...rest } = sc;
      h.secondaryContact = seedSecondaryContact(h.code, name, phoneDigits(phone ?? ''), rest.email) ?? {
        ...rest, ...splitName(name), designation: '', ...splitPhone(phone ?? '', country.dialCode),
        preferredLanguage: country.defaultLanguage,
        verification: { email: { status: 'UNVERIFIED' }, mobile: { status: 'UNVERIFIED' } },
      };
    }
  }
  return db;
}

/** Reads the database (seeding it on first run). Always a fresh copy: mutate it freely, call `saveDb` to keep. */
export function loadDb(): MockDb {
  const raw = storage().getItem(DB_KEY);
  if (raw) {
    try {
      return upgrade(JSON.parse(raw) as MockDb);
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
