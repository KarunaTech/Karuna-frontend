import type { AddressDto, IsoDate, IsoInstant, MoneyPaisa } from './common';
import type { MedicineOrderStatus } from './pharmacy';

/** Patient gender. */
export type Gender = 'MALE' | 'FEMALE' | 'OTHER';

/** Lab order state. */
export type LabOrderStatus = 'ORDERED' | 'RESULTED';

/** A patient; one account across all hospitals. A hospital may read a patient by id only once the patient has an appointment, visit, invoice or medicine order there (otherwise NOT_FOUND). */
export interface PatientDto {
  /** Patient id (equals the patient's `UserDto.id`). */
  id: string;
  /** Full name. */
  name: string;
  /** Mobile number; unique. */
  phone: string;
  /** Date of birth (AD). */
  dob?: IsoDate;
  /** Gender. */
  gender?: Gender;
  /** Home address; optional, but when given every part is required. */
  address?: AddressDto;
}

/** Registers a patient at a desk (walk-in or phone booking). */
export interface CreatePatientRequest {
  /** Full name. */
  name: string;
  /** Mobile number; must not exist yet. */
  phone: string;
  /** Date of birth (AD). */
  dob?: IsoDate;
  /** Gender. */
  gender?: Gender;
  /** Home address; optional, but when given every part is required. */
  address?: AddressDto;
}

/** Patient edits their own details. */
export interface UpdatePatientRequest {
  /** Full name. */
  name: string;
  /** Date of birth (AD). */
  dob?: IsoDate;
  /** Gender. */
  gender?: Gender;
  /** Home address; optional, but when given every part is required. */
  address?: AddressDto;
}

/** Staff lookup of patients. An exact 10 digit `phone` matches any patient. A name or partial phone needs at least 3 characters (otherwise VALIDATION) and returns only patients with an appointment or visit at the asking hospital. Audited. */
export interface PatientSearchQuery {
  /** Full 10 digit number (any patient), or a prefix (patients of this hospital). */
  phone?: string;
  /** Name fragment. */
  q?: string;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}

/** One consultation, opened from an appointment. */
export interface VisitDto {
  /** Visit id. */
  id: string;
  /** Appointment id. */
  appointmentId: string;
  /** Patient id. */
  patientId: string;
  /** Doctor profile id. */
  doctorProfileId: string;
  /** Hospital id. */
  hospitalId: string;
  /** When the doctor started the visit (UTC instant). */
  startedAt: IsoInstant;
  /** When the visit was closed (UTC instant). */
  closedAt?: IsoInstant;
}

/** Everything the visit workspace shows. */
export interface VisitDetailDto {
  /** The visit. */
  visit: VisitDto;
  /** The patient. */
  patient: PatientDto;
  /** Latest vitals. */
  vitals?: VitalsDto;
  /** Latest version of the clinical note. */
  note?: ClinicalNoteDto;
  /** Diagnoses. */
  diagnoses: DiagnosisDto[];
  /** Prescription. The visit's doctor may edit it, even after the visit is closed, until the pharmacy dispenses it. */
  prescription?: PrescriptionDto;
  /** State of the pharmacy order created from the prescription; once `DISPENSED` the prescription is locked. */
  medicineOrderStatus?: MedicineOrderStatus;
  /** Lab orders. */
  labOrders: LabOrderDto[];
}

/** Vital signs recorded in a visit. */
export interface VitalsDto {
  /** Visit id. */
  visitId: string;
  /** Systolic blood pressure, mmHg. */
  bpSys?: number;
  /** Diastolic blood pressure, mmHg. */
  bpDia?: number;
  /** Pulse, beats per minute. */
  pulse?: number;
  /** Temperature, °C. */
  tempC?: number;
  /** Weight, kg. */
  weightKg?: number;
  /** Oxygen saturation, percent. */
  spo2?: number;
  /** When recorded (UTC instant). */
  recordedAt: IsoInstant;
}

/** Records vitals; replaces the visit's previous vitals. */
export interface RecordVitalsRequest {
  /** Systolic blood pressure, mmHg. */
  bpSys?: number;
  /** Diastolic blood pressure, mmHg. */
  bpDia?: number;
  /** Pulse, beats per minute. */
  pulse?: number;
  /** Temperature, °C. */
  tempC?: number;
  /** Weight, kg. */
  weightKg?: number;
  /** Oxygen saturation, percent. */
  spo2?: number;
}

/** One version of a visit's clinical note. Notes are never overwritten. */
export interface ClinicalNoteDto {
  /** Note version id. */
  id: string;
  /** Visit id. */
  visitId: string;
  /** Version number, starting at 1. */
  version: number;
  /** Note text. */
  text: string;
  /** Author user id. */
  authorId: string;
  /** When this version was saved (UTC instant). */
  createdAt: IsoInstant;
}

/** Saves the note; always appends a new version. */
export interface SaveNoteRequest {
  /** Full note text. */
  text: string;
}

/** A diagnosis in a visit. */
export interface DiagnosisDto {
  /** Diagnosis id. */
  id: string;
  /** Visit id. */
  visitId: string;
  /** ICD-10 code. */
  code?: string;
  /** Diagnosis text. */
  text: string;
}

/** Adds a diagnosis. */
export interface SaveDiagnosisRequest {
  /** ICD-10 code. */
  code?: string;
  /** Diagnosis text. */
  text: string;
}

/** The prescription of a visit. */
export interface PrescriptionDto {
  /** Prescription id. */
  id: string;
  /** Visit id. */
  visitId: string;
  /** Prescribed medicines. */
  lines: PrescriptionLineDto[];
}

/** One prescribed medicine. */
export interface PrescriptionLineDto {
  /** Medicine id from the hospital's catalogue. */
  medicineId: string;
  /** Dose, e.g. "500 mg". */
  dose: string;
  /** Frequency, e.g. "1-0-1". */
  frequency: string;
  /** Number of days. */
  days: number;
  /** Total quantity to dispense. */
  qty: number;
}

/** A prescribed medicine with its name, for reading a record. */
export interface PrescriptionLineSummaryDto extends PrescriptionLineDto {
  /** Medicine name, e.g. Paracetamol. */
  medicineName: string;
  /** Strength, e.g. "500 mg". */
  strength: string;
}

/** A prescription as shown in a visit record. */
export interface PrescriptionSummaryDto {
  /** Prescription id. */
  id: string;
  /** Visit id. */
  visitId: string;
  /** Prescribed medicines with names. */
  lines: PrescriptionLineSummaryDto[];
}

/** Saves the prescription and creates a `PENDING` medicine order for the hospital pharmacy. */
export interface SavePrescriptionRequest {
  /** Prescribed medicines. */
  lines: PrescriptionLineDto[];
}

/** A lab test the hospital offers. */
export interface LabTestDto {
  /** Test code, e.g. `CBC`. */
  code: string;
  /** Test name. */
  name: string;
  /** Price in paisa. */
  pricePaisa: MoneyPaisa;
}

/** Lab tests ordered in a visit. */
export interface LabOrderDto {
  /** Lab order id. */
  id: string;
  /** Visit id. */
  visitId: string;
  /** Test codes. */
  tests: string[];
  /** State. */
  status: LabOrderStatus;
  /** Result text. */
  resultText?: string;
}

/** Orders lab tests; adds `LAB` lines to the visit's invoice. */
export interface OrderLabsRequest {
  /** Test codes from the hospital lab list. */
  tests: string[];
}

/** Enters a lab result. */
export interface ResultLabRequest {
  /** Result text. */
  resultText: string;
}

/** A patient's consent letting another hospital read their records. */
export interface ConsentDto {
  /** Consent id. */
  id: string;
  /** Patient id. */
  patientId: string;
  /** Hospital allowed to read. */
  grantedToHospitalId: string;
  /** False once revoked. */
  active: boolean;
  /** When granted (UTC instant). */
  createdAt: IsoInstant;
  /** When revoked (UTC instant). */
  revokedAt?: IsoInstant;
}

/** Grants a hospital access to the patient's records. */
export interface GrantConsentRequest {
  /** Hospital to grant access to. */
  hospitalId: string;
}

/** A patient's record across hospitals (only hospitals the caller may read). */
export interface PatientHistoryDto {
  /** The patient. */
  patient: PatientDto;
  /** Visits, newest first. */
  visits: VisitSummaryDto[];
  /** Other hospitals whose records are included (treating doctor or active consent). Empty means only the asking hospital's visits are returned. */
  sharedFromHospitalIds: string[];
  /** Why the doctor may read this record (set by `clinical.patientHistory`, absent on the patient's own records). */
  access?: HistoryAccess;
}

/**
 * Basis of a doctor's access to a patient history:
 * - `TREATING_DOCTOR`: the doctor has a booked (non-cancelled) appointment with the patient, at any hospital; the full record from every hospital, no consent needed.
 * - `CONSENT`: the patient has an active consent for the asking hospital; every hospital's visits.
 * - `HOSPITAL`: the patient is known at the asking hospital; that hospital's visits only.
 */
export type HistoryAccess = 'TREATING_DOCTOR' | 'CONSENT' | 'HOSPITAL';

/** One past visit with its clinical content. */
export interface VisitSummaryDto {
  /** The visit. */
  visit: VisitDto;
  /** Hospital name. */
  hospitalName: string;
  /** Doctor name. */
  doctorName: string;
  /** Latest note version. */
  note?: ClinicalNoteDto;
  /** Vitals. */
  vitals?: VitalsDto;
  /** Diagnoses. */
  diagnoses: DiagnosisDto[];
  /** Prescription. */
  prescription?: PrescriptionSummaryDto;
  /** Lab orders. */
  labOrders: LabOrderDto[];
}
