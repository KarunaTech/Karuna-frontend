// Mock handlers: staff lookup and registration of patients (walk-in and phone bookings at a desk).
import type { CreatePatientRequest, PageResponse, PatientDto, PatientSearchQuery } from '../../dto';
import { audit } from '../audit';
import { defineHandler, fail, invalid, requireRoleIn } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import { paginate } from '../paging';

const PHONE = /^\d{10}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const GENDERS = ['MALE', 'FEMALE', 'OTHER'];

/** Patients are one account across hospitals; the hospital in the path is the caller's tenant (R8). */
function searchPatients(ctx: MockCtx, hospitalId: string, query: PatientSearchQuery | undefined): PageResponse<PatientDto> {
  requireRoleIn(ctx, hospitalId, 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST');
  const phone = (query?.phone ?? '').trim();
  const q = (query?.q ?? '').trim().toLowerCase();
  if (!phone && !q) invalid({ q: 'Enter a phone number or a name' });
  const rows = ctx.db.patients
    .filter((p) => (!phone || p.phone.startsWith(phone)) && (!q || p.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
  return paginate(rows, query);
}

function createPatient(ctx: MockCtx, hospitalId: string, body: CreatePatientRequest): PatientDto {
  requireRoleIn(ctx, hospitalId, 'RECEPTIONIST');
  const errors: Record<string, string> = {};
  const name = body?.name?.trim() ?? '';
  const phone = body?.phone?.trim() ?? '';
  if (!name) errors.name = 'Name is required';
  if (!PHONE.test(phone)) errors.phone = 'Enter a 10 digit mobile number';
  else if (ctx.db.patients.some((p) => p.phone === phone)) errors.phone = 'A patient with this phone number already exists';
  if (body?.dob && !DATE.test(body.dob)) errors.dob = 'Enter the date of birth as YYYY-MM-DD';
  if (body?.gender && !GENDERS.includes(body.gender)) errors.gender = 'Choose male, female or other';
  if (Object.keys(errors).length > 0) invalid(errors);

  const patient: PatientDto = { id: uid('pt'), name, phone };
  if (body.dob) patient.dob = body.dob;
  if (body.gender) patient.gender = body.gender;
  ctx.db.patients.push(patient);
  ctx.db.users.push({ id: patient.id, name, phone, kind: 'PATIENT', globalRoles: ['PATIENT'], active: true });
  audit(ctx, 'CREATE', 'Patient', patient.id, patient.id, { hospitalId });
  return patient;
}

function getPatient(ctx: MockCtx, hospitalId: string, patientId: string): PatientDto {
  requireRoleIn(ctx, hospitalId, 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST');
  const patient = ctx.db.patients.find((p) => p.id === patientId);
  if (!patient) fail(404, 'NOT_FOUND', 'Patient not found');
  return patient;
}

export const patientHandlers = {
  'patients.search': defineHandler((ctx, req) => searchPatients(ctx, req.params.hospitalId, req.query as PatientSearchQuery | undefined)),
  'patients.create': defineHandler((ctx, req) => createPatient(ctx, req.params.hospitalId, req.body as CreatePatientRequest)),
  'patients.get': defineHandler((ctx, req) => getPatient(ctx, req.params.hospitalId, req.params.patientId)),
};
