// Mock handlers: staff lookup and registration of patients (walk-in and phone bookings at a desk).
import type { CreatePatientRequest, PageResponse, PatientDto, PatientSearchQuery, UpdatePatientRequest } from '../../dto';
import { checkAddress, isBlank } from '../address';
import { audit } from '../audit';
import { defineHandler, fail, invalid, positionsOf, requirePositionIn } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import { paginate } from '../paging';

const PHONE = /^\d{10}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const GENDERS = ['MALE', 'FEMALE', 'OTHER'];

const MIN_QUERY = 3;

/** Patient ids with an appointment, visit, invoice or medicine order at this hospital. */
export function knownHere(ctx: MockCtx, hospitalId: string): Set<string> {
  return new Set([
    ...ctx.db.appointments.filter((a) => a.hospitalId === hospitalId).map((a) => a.patientId),
    ...ctx.db.visits.filter((v) => v.hospitalId === hospitalId).map((v) => v.patientId),
    ...ctx.db.invoices.filter((i) => i.hospitalId === hospitalId).map((i) => i.patientId),
    ...ctx.db.medicineOrders.filter((o) => o.hospitalId === hospitalId).map((o) => o.patientId),
  ]);
}

/**
 * An exact 10 digit phone number matches any patient (a walk-in may be new to this hospital). Name and partial phone
 * queries need at least 3 characters (VALIDATION otherwise) and return only patients seen at this hospital.
 * The platform admin only ever gets patients seen at this hospital, and all of them when nothing is searched for.
 */
function searchPatients(ctx: MockCtx, hospitalId: string, query: PatientSearchQuery | undefined): PageResponse<PatientDto> {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST');
  const platform = positionsOf(ctx).has('PLATFORM_ADMIN');
  const phone = (query?.phone ?? '').trim();
  const q = (query?.q ?? '').trim().toLowerCase();
  const all = platform && !phone && !q;
  if (!phone && !q && !all) invalid({ q: 'Enter a phone number or a name' });
  const exact = PHONE.test(phone) && !q;
  if (!exact && !all && Math.max(phone.length, q.length) < MIN_QUERY) invalid({ q: 'Enter at least 3 characters, or the full 10 digit mobile number' });
  const here = exact && !platform ? null : knownHere(ctx, hospitalId);
  const rows = ctx.db.patients
    .filter((p) => (!here || here.has(p.id)) && (exact ? p.phone === phone : (!phone || p.phone.startsWith(phone)) && (!q || p.name.toLowerCase().includes(q))))
    .sort((a, b) => a.name.localeCompare(b.name));
  audit(ctx, 'SEARCH', 'Patient', 'search', undefined, { hospitalId });
  return paginate(rows, query);
}

function createPatient(ctx: MockCtx, hospitalId: string, body: CreatePatientRequest): PatientDto {
  requirePositionIn(ctx, hospitalId, 'RECEPTIONIST');
  const errors: Record<string, string> = {};
  const name = body?.name?.trim() ?? '';
  const phone = body?.phone?.trim() ?? '';
  if (!name) errors.name = 'Name is required';
  if (!PHONE.test(phone)) errors.phone = 'Enter a 10 digit mobile number';
  else if (ctx.db.patients.some((p) => p.phone === phone)) errors.phone = 'A patient with this phone number already exists';
  if (body?.dob && !DATE.test(body.dob)) errors.dob = 'Enter the date of birth as YYYY-MM-DD';
  if (body?.gender && !GENDERS.includes(body.gender)) errors.gender = 'Choose male, female or other';
  const address = isBlank(body?.address) ? undefined : checkAddress(body?.address, 'address', errors, ctx.db.countryConfigs);
  if (Object.keys(errors).length > 0) invalid(errors);

  const patient: PatientDto = { id: uid('pt'), name, phone };
  if (body.dob) patient.dob = body.dob;
  if (body.gender) patient.gender = body.gender;
  if (address) patient.address = address;
  ctx.db.patients.push(patient);
  ctx.db.users.push({ id: patient.id, name, phone, kind: 'PATIENT', globalPositions: ['PATIENT'], active: true });
  audit(ctx, 'CREATE', 'Patient', patient.id, patient.id, { hospitalId });
  return patient;
}

function getPatient(ctx: MockCtx, hospitalId: string, patientId: string): PatientDto {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST');
  // A patient is visible to a hospital only once they have an appointment or a visit there; anyone else is NOT_FOUND.
  const patient = knownHere(ctx, hospitalId).has(patientId) ? ctx.db.patients.find((p) => p.id === patientId) : undefined;
  if (!patient) fail(404, 'NOT_FOUND', 'Patient not found');
  audit(ctx, 'READ', 'Patient', patient.id, patient.id, { hospitalId });
  return patient;
}

function ownPatient(ctx: MockCtx): PatientDto {
  const id = ctx.session?.user.id;
  const patient = ctx.db.patients.find((p) => p.id === id);
  if (!patient) fail(404, 'NOT_FOUND', 'Patient not found');
  return patient;
}

/** The logged-in patient's own record (endpoint positions already limit this to PATIENT). */
function updateMe(ctx: MockCtx, body: UpdatePatientRequest): PatientDto {
  const patient = ownPatient(ctx);
  const errors: Record<string, string> = {};
  const name = body?.name?.trim() ?? '';
  if (!name) errors.name = 'Name is required';
  if (body?.dob && !DATE.test(body.dob)) errors.dob = 'Enter the date of birth as YYYY-MM-DD';
  if (body?.gender && !GENDERS.includes(body.gender)) errors.gender = 'Choose male, female or other';
  const address = isBlank(body?.address) ? undefined : checkAddress(body?.address, 'address', errors, ctx.db.countryConfigs);
  if (Object.keys(errors).length > 0) invalid(errors);
  patient.name = name;
  if (address) patient.address = address;
  else delete patient.address;
  if (body.dob) patient.dob = body.dob;
  else delete patient.dob;
  if (body.gender) patient.gender = body.gender;
  else delete patient.gender;
  const user = ctx.db.users.find((u) => u.id === patient.id);
  if (user) user.name = name;
  // The mock keeps denormalized copies of the name; a real backend resolves it at read time instead.
  for (const a of ctx.db.appointments) if (a.patientId === patient.id) a.patientName = name;
  for (const o of ctx.db.medicineOrders) if (o.patientId === patient.id) o.patientName = name;
  audit(ctx, 'UPDATE', 'Patient', patient.id, patient.id);
  return patient;
}

export const patientHandlers = {
  'patients.search': defineHandler((ctx, req) => searchPatients(ctx, req.params.hospitalId, req.query as PatientSearchQuery | undefined)),
  'patients.create': defineHandler((ctx, req) => createPatient(ctx, req.params.hospitalId, req.body as CreatePatientRequest)),
  'patients.me': defineHandler((ctx) => ownPatient(ctx)),
  'patients.updateMe': defineHandler((ctx, req) => updateMe(ctx, req.body as UpdatePatientRequest)),
  'patients.get': defineHandler((ctx, req) => getPatient(ctx, req.params.hospitalId, req.params.patientId)),
};
