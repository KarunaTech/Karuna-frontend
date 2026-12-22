// Mock handlers: visits, vitals, versioned notes, diagnoses, prescriptions, lab orders, history and patient consent.
import type {
  AppointmentDto,
  ClinicalNoteDto,
  ConsentDto,
  DiagnosisDto,
  GrantConsentRequest,
  InvoiceLineDto,
  LabOrderDto,
  LabTestDto,
  MedicineOrderDto,
  OrderLabsRequest,
  PatientHistoryDto,
  PrescriptionDto,
  RecordVitalsRequest,
  ResultLabRequest,
  SaveDiagnosisRequest,
  SaveNoteRequest,
  SavePrescriptionRequest,
  VisitDetailDto,
  VisitDto,
  VisitSummaryDto,
  VitalsDto,
} from '../../dto';
import { audit } from '../audit';
import { defineHandler, fail, invalid, positionsOf, requireHospital, requirePositionIn, requireSession } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import type { MockDb } from '../db';
import { addInvoiceLines } from './billing';
import { knownHere } from './patients';

// ---- lookups and guards ----

function visitOrThrow(db: MockDb, id: string): VisitDto {
  const visit = db.visits.find((v) => v.id === id);
  if (!visit) fail(404, 'NOT_FOUND', 'Visit not found');
  return visit;
}

function appointmentOf(db: MockDb, visit: VisitDto): AppointmentDto {
  const appt = db.appointments.find((a) => a.id === visit.appointmentId);
  if (!appt) fail(404, 'NOT_FOUND', 'Appointment not found');
  return appt;
}

/** The caller works as DOCTOR in the appointment's hospital under the profile of its assignment (R8 + controller rule 1). */
function requireVisitDoctor(ctx: MockCtx, appt: AppointmentDto): void {
  requireHospital(ctx, appt.hospitalId);
  const assignment = ctx.db.assignments.find((a) => a.id === appt.assignmentId);
  const own = ctx.session?.memberships.some(
    (m) => m.hospitalId === appt.hospitalId && m.positions.includes('DOCTOR') && !!assignment && m.doctorProfileId === assignment.doctorProfileId,
  );
  if (!own) fail(403, 'FORBIDDEN', 'Only the doctor of this visit may do this');
}

/** Guard of every visit write: the visit's doctor, visit still open. */
function openVisitFor(ctx: MockCtx, visitId: string): VisitDto {
  const visit = visitOrThrow(ctx.db, visitId);
  requireVisitDoctor(ctx, appointmentOf(ctx.db, visit));
  if (visit.closedAt) invalid({ visitId: 'This visit is closed' });
  return visit;
}

function auditVisit(ctx: MockCtx, action: string, entity: string, entityId: string, visit: VisitDto): void {
  audit(ctx, action, entity, entityId, visit.patientId, { hospitalId: visit.hospitalId });
}

const latestNote = (db: MockDb, visitId: string): ClinicalNoteDto | undefined =>
  db.notes.filter((n) => n.visitId === visitId).sort((a, b) => b.version - a.version)[0];

// ---- visits ----

function startVisit(ctx: MockCtx, appointmentId: string): VisitDto {
  const appt = ctx.db.appointments.find((a) => a.id === appointmentId);
  if (!appt) fail(404, 'NOT_FOUND', 'Appointment not found');
  requireVisitDoctor(ctx, appt);
  const existing = ctx.db.visits.find((v) => v.appointmentId === appointmentId);
  if (existing) {
    auditVisit(ctx, 'READ', 'Visit', existing.id, existing);
    return existing;
  }
  if (appt.status !== 'CHECKED_IN' && appt.status !== 'IN_CONSULTATION') {
    invalid({ appointmentId: 'The patient must be checked in before the visit starts' });
  }
  const visit: VisitDto = {
    id: uid('vis'),
    appointmentId,
    patientId: appt.patientId,
    doctorProfileId: appt.doctorProfileId,
    hospitalId: appt.hospitalId,
    startedAt: ctx.now().toISOString(),
  };
  ctx.db.visits.push(visit);
  appt.status = 'IN_CONSULTATION';
  auditVisit(ctx, 'CREATE', 'Visit', visit.id, visit);
  return visit;
}

function getVisit(ctx: MockCtx, visitId: string): VisitDetailDto {
  const visit = visitOrThrow(ctx.db, visitId);
  requirePositionIn(ctx, visit.hospitalId, 'DOCTOR');
  const patient = ctx.db.patients.find((p) => p.id === visit.patientId);
  if (!patient) fail(404, 'NOT_FOUND', 'Patient not found');
  const detail: VisitDetailDto = {
    visit,
    patient,
    diagnoses: ctx.db.diagnoses.filter((d) => d.visitId === visitId),
    labOrders: ctx.db.labOrders.filter((l) => l.visitId === visitId),
  };
  const vitals = ctx.db.vitals.find((v) => v.visitId === visitId);
  if (vitals) detail.vitals = vitals;
  const note = latestNote(ctx.db, visitId);
  if (note) detail.note = note;
  const prescription = ctx.db.prescriptions.find((p) => p.visitId === visitId);
  if (prescription) {
    detail.prescription = prescription;
    const order = ctx.db.medicineOrders.find((o) => o.prescriptionId === prescription.id);
    if (order) detail.medicineOrderStatus = order.status;
  }
  auditVisit(ctx, 'READ', 'Visit', visit.id, visit);
  return detail;
}

function closeVisit(ctx: MockCtx, visitId: string): VisitDto {
  const visit = openVisitFor(ctx, visitId);
  visit.closedAt = ctx.now().toISOString();
  appointmentOf(ctx.db, visit).status = 'COMPLETED';
  auditVisit(ctx, 'UPDATE', 'Visit', visit.id, visit);
  return visit;
}

// ---- vitals, notes, diagnoses ----

const VITAL_FIELDS = ['bpSys', 'bpDia', 'pulse', 'tempC', 'weightKg', 'spo2'] as const;

function recordVitals(ctx: MockCtx, visitId: string, body: RecordVitalsRequest): VitalsDto {
  const visit = openVisitFor(ctx, visitId);
  const errors: Record<string, string> = {};
  const given = VITAL_FIELDS.filter((f) => body?.[f] !== undefined);
  for (const f of given) {
    const v = body[f];
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) errors[f] = 'Enter a number above 0';
  }
  if (given.length === 0) errors.vitals = 'Enter at least one value';
  if (Object.keys(errors).length > 0) invalid(errors);
  const vitals: VitalsDto = { visitId, recordedAt: ctx.now().toISOString() };
  for (const f of given) vitals[f] = body[f];
  ctx.db.vitals = ctx.db.vitals.filter((v) => v.visitId !== visitId);
  ctx.db.vitals.push(vitals);
  auditVisit(ctx, 'UPDATE', 'Vitals', visitId, visit);
  return vitals;
}

function saveNote(ctx: MockCtx, visitId: string, body: SaveNoteRequest): ClinicalNoteDto {
  const visit = openVisitFor(ctx, visitId);
  if (typeof body?.text !== 'string' || !body.text.trim()) invalid({ text: 'Note text is required' });
  const note: ClinicalNoteDto = {
    id: uid('note'),
    visitId,
    version: (latestNote(ctx.db, visitId)?.version ?? 0) + 1,
    text: body.text,
    authorId: ctx.user?.id ?? '',
    createdAt: ctx.now().toISOString(),
  };
  ctx.db.notes.push(note);
  auditVisit(ctx, 'CREATE', 'ClinicalNote', note.id, visit);
  return note;
}

function noteVersions(ctx: MockCtx, visitId: string): ClinicalNoteDto[] {
  const visit = visitOrThrow(ctx.db, visitId);
  requirePositionIn(ctx, visit.hospitalId, 'DOCTOR');
  auditVisit(ctx, 'READ', 'ClinicalNote', visit.id, visit);
  return ctx.db.notes.filter((n) => n.visitId === visitId).sort((a, b) => b.version - a.version);
}

function addDiagnosis(ctx: MockCtx, visitId: string, body: SaveDiagnosisRequest): DiagnosisDto {
  const visit = openVisitFor(ctx, visitId);
  if (typeof body?.text !== 'string' || !body.text.trim()) invalid({ text: 'Diagnosis text is required' });
  const dx: DiagnosisDto = { id: uid('dx'), visitId, text: body.text.trim() };
  if (body.code?.trim()) dx.code = body.code.trim();
  ctx.db.diagnoses.push(dx);
  auditVisit(ctx, 'CREATE', 'Diagnosis', dx.id, visit);
  return dx;
}

// ---- prescription and labs ----

/** The visit's doctor may write or edit the prescription while the visit is open and after it is closed, until the pharmacy dispenses it. */
function savePrescription(ctx: MockCtx, visitId: string, body: SavePrescriptionRequest): PrescriptionDto {
  const visit = visitOrThrow(ctx.db, visitId);
  requireVisitDoctor(ctx, appointmentOf(ctx.db, visit));
  const lines = body?.lines;
  if (!Array.isArray(lines) || lines.length === 0) invalid({ lines: 'Add at least one medicine' });
  const errors: Record<string, string> = {};
  lines.forEach((l, i) => {
    if (!ctx.db.medicines.some((m) => m.id === l.medicineId && m.hospitalId === visit.hospitalId)) errors[`lines[${i}].medicineId`] = 'Choose a medicine of this hospital';
    if (!Number.isInteger(l.qty) || l.qty <= 0) errors[`lines[${i}].qty`] = 'Quantity must be a whole number above 0';
    if (!Number.isInteger(l.days) || l.days <= 0) errors[`lines[${i}].days`] = 'Days must be a whole number above 0';
    if (!l.dose?.trim()) errors[`lines[${i}].dose`] = 'Dose is required';
    if (!l.frequency?.trim()) errors[`lines[${i}].frequency`] = 'Frequency is required';
  });
  if (Object.keys(errors).length > 0) invalid(errors);

  let rx = ctx.db.prescriptions.find((p) => p.visitId === visitId);
  const order = rx ? ctx.db.medicineOrders.find((o) => o.prescriptionId === rx!.id) : undefined;
  if (order && order.status !== 'PENDING') invalid({ lines: 'The pharmacy has already dispensed this prescription' });
  const clean = lines.map((l) => ({ medicineId: l.medicineId, dose: l.dose.trim(), frequency: l.frequency.trim(), days: l.days, qty: l.qty }));
  if (rx) rx.lines = clean;
  else {
    rx = { id: uid('rx'), visitId, lines: clean };
    ctx.db.prescriptions.push(rx);
  }
  const orderLines = clean.map((l) => ({ medicineId: l.medicineId, qty: l.qty }));
  if (order) order.lines = orderLines;
  else {
    const patient = ctx.db.patients.find((p) => p.id === visit.patientId);
    const created: MedicineOrderDto = {
      id: uid('mo'),
      hospitalId: visit.hospitalId,
      prescriptionId: rx.id,
      patientId: visit.patientId,
      lines: orderLines,
      status: 'PENDING',
      createdAt: ctx.now().toISOString(),
    };
    if (patient) created.patientName = patient.name;
    ctx.db.medicineOrders.push(created);
  }
  auditVisit(ctx, 'UPDATE', 'Prescription', rx.id, visit);
  return rx;
}

function listLabTests(ctx: MockCtx, hospitalId: string): LabTestDto[] {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'DOCTOR');
  return ctx.db.labTests.filter((t) => t.hospitalId === hospitalId).map(({ hospitalId: _h, ...t }) => t);
}

function orderLabs(ctx: MockCtx, visitId: string, body: OrderLabsRequest): LabOrderDto {
  const visit = openVisitFor(ctx, visitId);
  const tests = body?.tests;
  if (!Array.isArray(tests) || tests.length === 0) invalid({ tests: 'Choose at least one test' });
  if (new Set(tests).size !== tests.length) invalid({ tests: 'A test is listed twice' });
  const priced = tests.map((code) => ctx.db.labTests.find((t) => t.hospitalId === visit.hospitalId && t.code === code));
  const unknown = tests.filter((_c, i) => !priced[i]);
  if (unknown.length > 0) invalid({ tests: `Not offered by this hospital: ${unknown.join(', ')}` });
  const appt = appointmentOf(ctx.db, visit);
  const invoice = ctx.db.invoices.find((i) => i.id === appt.invoiceId);
  if (!invoice) fail(404, 'NOT_FOUND', 'Invoice not found');

  const lab: LabOrderDto = { id: uid('lab'), visitId, tests: [...tests], status: 'ORDERED' };
  ctx.db.labOrders.push(lab);
  const lines: InvoiceLineDto[] = priced.map((t) => ({
    kind: 'LAB',
    refId: lab.id,
    description: t!.name,
    qty: 1,
    unitPaisa: t!.pricePaisa,
    amountPaisa: t!.pricePaisa,
  }));
  addInvoiceLines(invoice, lines);
  auditVisit(ctx, 'CREATE', 'LabOrder', lab.id, visit);
  audit(ctx, 'UPDATE', 'Invoice', invoice.id, visit.patientId, { hospitalId: visit.hospitalId });
  return lab;
}

function resultLab(ctx: MockCtx, labOrderId: string, body: ResultLabRequest): LabOrderDto {
  const lab = ctx.db.labOrders.find((l) => l.id === labOrderId);
  if (!lab) fail(404, 'NOT_FOUND', 'Lab order not found');
  // Results arrive after the consultation, so a closed visit is fine; the visit's doctor is still required.
  const visit = visitOrThrow(ctx.db, lab.visitId);
  requireVisitDoctor(ctx, appointmentOf(ctx.db, visit));
  if (lab.status === 'RESULTED') invalid({ labOrderId: 'This lab order already has a result' });
  if (typeof body?.resultText !== 'string' || !body.resultText.trim()) invalid({ resultText: 'Result is required' });
  lab.status = 'RESULTED';
  lab.resultText = body.resultText.trim();
  auditVisit(ctx, 'UPDATE', 'LabOrder', lab.id, visit);
  return lab;
}

// ---- history and consent ----

function summarise(db: MockDb, visit: VisitDto): VisitSummaryDto {
  const summary: VisitSummaryDto = {
    visit,
    hospitalName: db.hospitals.find((h) => h.id === visit.hospitalId)?.name ?? '',
    doctorName: db.doctorProfiles.find((d) => d.id === visit.doctorProfileId)?.name ?? '',
    diagnoses: db.diagnoses.filter((d) => d.visitId === visit.id),
    labOrders: db.labOrders.filter((l) => l.visitId === visit.id),
  };
  const note = latestNote(db, visit.id);
  if (note) summary.note = note;
  const vitals = db.vitals.find((v) => v.visitId === visit.id);
  if (vitals) summary.vitals = vitals;
  const prescription = db.prescriptions.find((p) => p.visitId === visit.id);
  if (prescription) {
    summary.prescription = {
      ...prescription,
      lines: prescription.lines.map((l) => {
        const med = db.medicines.find((m) => m.id === l.medicineId);
        return { ...l, medicineName: med?.name ?? l.medicineId, strength: med?.strength ?? '' };
      }),
    };
  }
  return summary;
}

function historyOf(db: MockDb, patientId: string, allowed: (visit: VisitDto) => boolean, sharedFromHospitalIds: string[] = []): PatientHistoryDto {
  const patient = db.patients.find((p) => p.id === patientId);
  if (!patient) fail(404, 'NOT_FOUND', 'Patient not found');
  const visits = db.visits
    .filter((v) => v.patientId === patientId && allowed(v))
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .map((v) => summarise(db, v));
  return { patient, visits, sharedFromHospitalIds };
}

/** The caller is a doctor (under any of their profiles) with a booked, non-cancelled appointment for this patient, at any hospital. */
function isTreatingDoctor(ctx: MockCtx, patientId: string): boolean {
  const profiles = new Set(
    (ctx.session?.memberships ?? []).filter((m) => m.positions.includes('DOCTOR') && m.doctorProfileId).map((m) => m.doctorProfileId as string),
  );
  return ctx.db.appointments.some((a) => a.patientId === patientId && profiles.has(a.doctorProfileId) && a.status !== 'CANCELLED');
}

/**
 * History access, in order:
 * 1. TREATING_DOCTOR — the caller has an appointment with this patient: the full record from every hospital, no consent needed.
 * 2. CONSENT — the patient has an active consent for this hospital: every hospital's visits.
 * 3. HOSPITAL — the patient is known at this hospital: this hospital's visits only.
 * The platform admin always gets rule 3, whatever the consents.
 * Otherwise NOT_FOUND. Every call is audited.
 */
function patientHistory(ctx: MockCtx, hospitalId: string, patientId: string): PatientHistoryDto {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'DOCTOR');
  const platform = positionsOf(ctx).has('PLATFORM_ADMIN');
  const treating = !platform && isTreatingDoctor(ctx, patientId);
  const shared = !platform && ctx.db.consents.some((c) => c.patientId === patientId && c.grantedToHospitalId === hospitalId && c.active);
  if (!treating && !shared && !knownHere(ctx, hospitalId).has(patientId)) fail(404, 'NOT_FOUND', 'Patient not found');
  const all = treating || shared;
  const sharedFrom = all ? ctx.db.hospitals.filter((h) => h.id !== hospitalId).map((h) => h.id) : [];
  const history = historyOf(ctx.db, patientId, (v) => v.hospitalId === hospitalId || all, sharedFrom);
  history.access = treating ? 'TREATING_DOCTOR' : shared ? 'CONSENT' : 'HOSPITAL';
  audit(ctx, 'READ', 'PatientHistory', patientId, patientId, { hospitalId });
  return history;
}

function myRecords(ctx: MockCtx): PatientHistoryDto {
  const patientId = requireSession(ctx).user.id;
  const history = historyOf(ctx.db, patientId, () => true);
  audit(ctx, 'READ', 'PatientHistory', patientId, patientId, { hospitalId: '' });
  return history;
}

function grantConsent(ctx: MockCtx, body: GrantConsentRequest): ConsentDto {
  const patientId = requireSession(ctx).user.id;
  if (!ctx.db.hospitals.some((h) => h.id === body?.hospitalId)) invalid({ hospitalId: 'Choose a hospital' });
  const existing = ctx.db.consents.find((c) => c.patientId === patientId && c.grantedToHospitalId === body.hospitalId && c.active);
  if (existing) return existing;
  const consent: ConsentDto = { id: uid('consent'), patientId, grantedToHospitalId: body.hospitalId, active: true, createdAt: ctx.now().toISOString() };
  ctx.db.consents.push(consent);
  audit(ctx, 'CREATE', 'Consent', consent.id, patientId, { hospitalId: body.hospitalId });
  return consent;
}

function revokeConsent(ctx: MockCtx, consentId: string): ConsentDto {
  const patientId = requireSession(ctx).user.id;
  const consent = ctx.db.consents.find((c) => c.id === consentId);
  if (!consent) fail(404, 'NOT_FOUND', 'Consent not found');
  if (consent.patientId !== patientId) fail(403, 'FORBIDDEN', 'This is not your consent');
  if (consent.active) {
    consent.active = false;
    consent.revokedAt = ctx.now().toISOString();
    audit(ctx, 'UPDATE', 'Consent', consent.id, patientId, { hospitalId: consent.grantedToHospitalId });
  }
  return consent;
}

export const clinicalHandlers = {
  'clinical.startVisit': defineHandler((ctx, req) => startVisit(ctx, req.params.appointmentId)),
  'clinical.getVisit': defineHandler((ctx, req) => getVisit(ctx, req.params.visitId)),
  'clinical.recordVitals': defineHandler((ctx, req) => recordVitals(ctx, req.params.visitId, req.body as RecordVitalsRequest)),
  'clinical.saveNote': defineHandler((ctx, req) => saveNote(ctx, req.params.visitId, req.body as SaveNoteRequest)),
  'clinical.noteVersions': defineHandler((ctx, req) => noteVersions(ctx, req.params.visitId)),
  'clinical.addDiagnosis': defineHandler((ctx, req) => addDiagnosis(ctx, req.params.visitId, req.body as SaveDiagnosisRequest)),
  'clinical.savePrescription': defineHandler((ctx, req) => savePrescription(ctx, req.params.visitId, req.body as SavePrescriptionRequest)),
  'clinical.orderLabs': defineHandler((ctx, req) => orderLabs(ctx, req.params.visitId, req.body as OrderLabsRequest)),
  'clinical.resultLab': defineHandler((ctx, req) => resultLab(ctx, req.params.labOrderId, req.body as ResultLabRequest)),
  'clinical.closeVisit': defineHandler((ctx, req) => closeVisit(ctx, req.params.visitId)),
  'clinical.listLabTests': defineHandler((ctx, req) => listLabTests(ctx, req.params.hospitalId)),
  'clinical.patientHistory': defineHandler((ctx, req) => patientHistory(ctx, req.params.hospitalId, req.params.patientId)),
  'clinical.myRecords': defineHandler((ctx) => myRecords(ctx)),
  'clinical.listConsents': defineHandler((ctx) => ctx.db.consents.filter((c) => c.patientId === requireSession(ctx).user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
  'clinical.grantConsent': defineHandler((ctx, req) => grantConsent(ctx, req.body as GrantConsentRequest)),
  'clinical.revokeConsent': defineHandler((ctx, req) => revokeConsent(ctx, req.params.consentId)),
};
