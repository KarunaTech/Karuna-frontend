// Mock handlers: hospital setup (platform admin), departments, desks and staff (client admin), desk links (department head).
import { HOSPITAL_TYPES } from '../../dto';
import type {
  HospitalType,
  UpdateHospitalRequest,
  AppointHeadRequest,
  AssignDesksRequest,
  CreateDeskRequest,
  CreateDepartmentRequest,
  CreateHospitalRequest,
  CreateHospitalResultDto,
  CreateStaffRequest,
  CreateStaffResultDto,
  DepartmentDto,
  HospitalDto,
  ReceptionDeskDto,
  Position,
  SetDeskDepartmentsRequest,
  StaffDto,
  UpdateDeskRequest,
  UpdateHospitalSettingsRequest,
  UpdateStaffRequest,
} from '../../dto';
import { checkAddress, checkContact, checkEmail, isBlank } from '../address';
import { approvedAt } from '../approval';
import { audit } from '../audit';
import { defineHandler, fail, invalid, requireHospital, requirePositionIn } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import { membershipActive } from '../db';
import type { MockDb, MockMembership, MockUser } from '../db';

/** Positions a client admin may hand out; DEPT_HEAD only comes from `appointHead`. */
const ASSIGNABLE_POSITIONS: Position[] = ['CLIENT_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST'];

const DEFAULT_SETTINGS = { cancelBeforeHours: 4, refundPercent: 80, slotHoldMinutes: 5 };

/** Departments whose desks the user works at in `hospitalId` (union of the departments of their desks). */
export function visibleDepartmentIds(db: MockDb, userId: string, hospitalId: string): string[] {
  const membership = db.memberships.find((m) => m.userId === userId && m.hospitalId === hospitalId);
  if (!membership) return [];
  const out = new Set<string>();
  for (const desk of db.desks) {
    if (desk.hospitalId === hospitalId && membershipActive(membership) && membership.deskIds.includes(desk.id)) for (const d of desk.departmentIds) out.add(d);
  }
  return [...out];
}

function hospitalOrThrow(db: MockDb, hospitalId: string): HospitalDto {
  const h = db.hospitals.find((x) => x.id === hospitalId);
  if (!h) fail(404, 'NOT_FOUND', 'Hospital not found');
  return h;
}

function deskOrThrow(db: MockDb, hospitalId: string, deskId: string): ReceptionDeskDto {
  const d = db.desks.find((x) => x.id === deskId && x.hospitalId === hospitalId);
  if (!d) fail(404, 'NOT_FOUND', 'Desk not found');
  return d;
}

function membershipOrThrow(db: MockDb, hospitalId: string, userId: string): { user: MockUser; membership: MockMembership } {
  const membership = db.memberships.find((m) => m.hospitalId === hospitalId && m.userId === userId);
  const user = db.users.find((u) => u.id === userId);
  if (!membership || !user) fail(404, 'NOT_FOUND', 'Staff member not found in this hospital');
  return { user, membership };
}

function toStaffDto(m: MockMembership, user: MockUser): StaffDto {
  const dto: StaffDto = {
    id: user.id,
    hospitalId: m.hospitalId,
    name: user.name,
    positions: [...m.positions],
    deskIds: [...m.deskIds],
    active: membershipActive(m),
    email: user.email ?? '',
  };
  if (user.phone) dto.phone = user.phone;
  if (user.address) dto.address = { ...user.address };
  if (m.doctorProfileId) dto.doctorProfileId = m.doctorProfileId;
  return dto;
}

function staffDto(db: MockDb, hospitalId: string, userId: string): StaffDto {
  const { user, membership } = membershipOrThrow(db, hospitalId, userId);
  return toStaffDto(membership, user);
}

function validateSettings(s: UpdateHospitalSettingsRequest | undefined): void {
  const errors: Record<string, string> = {};
  if (!Number.isInteger(s?.cancelBeforeHours) || (s?.cancelBeforeHours as number) < 0) errors.cancelBeforeHours = 'Enter a whole number of hours, 0 or more';
  if (!Number.isInteger(s?.refundPercent) || (s?.refundPercent as number) < 0 || (s?.refundPercent as number) > 100) errors.refundPercent = 'Enter a percent from 0 to 100';
  if (Object.keys(errors).length > 0) invalid(errors);
}

function randomPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 10 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

/** Staff emails are unique platform-wide (patients are not counted). */
function emailTaken(db: MockDb, email: string, exceptUserId?: string): boolean {
  return db.users.some((u) => u.kind === 'STAFF' && u.id !== exceptUserId && u.email?.toLowerCase() === email);
}

/** Checks the details shared by create and update: name, type, address, phone and contacts. */
function checkDetails(body: UpdateHospitalRequest | CreateHospitalRequest | undefined, errors: Record<string, string>) {
  for (const f of ['name', 'phone'] as const) if (!body?.[f]?.trim()) errors[f] = 'This field is required';
  if (!HOSPITAL_TYPES.includes(body?.type as HospitalType)) errors.type = 'Choose the type of hospital';
  const address = checkAddress(body?.address, 'address', errors);
  const primaryContact = checkContact(body?.primaryContact, 'primaryContact', errors);
  const secondaryContact = isBlank(body?.secondaryContact) ? undefined : checkContact(body?.secondaryContact, 'secondaryContact', errors);
  return { name: body?.name?.trim() ?? '', type: body?.type as HospitalType, phone: body?.phone?.trim() ?? '', address, primaryContact, secondaryContact };
}

function create(ctx: MockCtx, body: CreateHospitalRequest): CreateHospitalResultDto {
  const errors: Record<string, string> = {};
  const code = body?.code?.trim().toUpperCase() ?? '';
  if (!code) errors.code = 'Code is required';
  else if (ctx.db.hospitals.some((h) => h.code.toUpperCase() === code)) errors.code = 'This hospital code is already used';
  const { name, type, phone, address, primaryContact, secondaryContact } = checkDetails(body, errors);
  if (!body?.adminName?.trim()) errors.adminName = 'This field is required';
  const adminEmail = checkEmail(body?.adminEmail, 'adminEmail', errors);
  if (!errors.adminEmail && emailTaken(ctx.db, adminEmail)) errors.adminEmail = 'This email is already used';
  const settings = { ...DEFAULT_SETTINGS, ...(body?.settings ?? {}) };
  if (body?.settings) {
    try {
      validateSettings(settings);
    } catch {
      errors.settings = 'Check the cancellation window and refund percent';
    }
  }
  if (Object.keys(errors).length > 0) invalid(errors);

  const hospital: HospitalDto = {
    id: `hos-${code.toLowerCase()}`,
    code,
    name,
    type,
    address,
    phone,
    primaryContact,
    active: true,
    settings,
  };
  if (secondaryContact) hospital.secondaryContact = secondaryContact;
  ctx.db.hospitals.push(hospital);
  const initialPassword = randomPassword();
  const user: MockUser = { id: uid('usr'), name: body.adminName.trim(), password: initialPassword, email: adminEmail, kind: 'STAFF', globalPositions: [], active: true };
  ctx.db.users.push(user);
  const membership: MockMembership = { userId: user.id, hospitalId: hospital.id, positions: ['CLIENT_ADMIN'], deskIds: [], headOfDepartmentIds: [] };
  ctx.db.memberships.push(membership);
  audit(ctx, 'CREATE', 'Hospital', hospital.id, undefined, { hospitalId: hospital.id });
  return { hospital, admin: toStaffDto(membership, user), initialPassword };
}

function update(ctx: MockCtx, hospitalId: string, body: UpdateHospitalRequest): HospitalDto {
  const h = hospitalOrThrow(ctx.db, hospitalId);
  const errors: Record<string, string> = {};
  const d = checkDetails(body, errors);
  if (typeof body?.active !== 'boolean') errors.active = 'Active is required';
  if (Object.keys(errors).length > 0) invalid(errors);
  Object.assign(h, { name: d.name, type: d.type, phone: d.phone, address: d.address, primaryContact: d.primaryContact, active: body.active });
  if (d.secondaryContact) h.secondaryContact = d.secondaryContact;
  else delete h.secondaryContact;
  audit(ctx, 'UPDATE', 'Hospital', h.id, undefined, { hospitalId });
  return h;
}

function updateSettings(ctx: MockCtx, hospitalId: string, body: UpdateHospitalSettingsRequest): HospitalDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN', 'PLATFORM_ADMIN');
  const h = hospitalOrThrow(ctx.db, hospitalId);
  validateSettings(body);
  h.settings = { ...h.settings, cancelBeforeHours: body.cancelBeforeHours, refundPercent: body.refundPercent };
  audit(ctx, 'UPDATE', 'Hospital', h.id, undefined, { hospitalId });
  return h;
}

function createDepartment(ctx: MockCtx, hospitalId: string, body: CreateDepartmentRequest): DepartmentDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  hospitalOrThrow(ctx.db, hospitalId);
  const name = body?.name?.trim() ?? '';
  if (!name) invalid({ name: 'Name is required' });
  if (ctx.db.departments.some((d) => d.hospitalId === hospitalId && d.name.toLowerCase() === name.toLowerCase())) invalid({ name: 'This department already exists' });
  const dept: DepartmentDto = { id: uid('dep'), hospitalId, name };
  ctx.db.departments.push(dept);
  audit(ctx, 'CREATE', 'Department', dept.id, undefined, { hospitalId });
  return dept;
}

function appointHead(ctx: MockCtx, hospitalId: string, departmentId: string, body: AppointHeadRequest): DepartmentDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  const dept = ctx.db.departments.find((d) => d.id === departmentId && d.hospitalId === hospitalId);
  if (!dept) fail(404, 'NOT_FOUND', 'Department not found');
  const target = ctx.db.memberships.find((m) => m.hospitalId === hospitalId && m.userId === body?.userId);
  const user = ctx.db.users.find((u) => u.id === body?.userId);
  if (!target || !user || user.kind !== 'STAFF' || !user.active || !membershipActive(target)) invalid({ userId: 'Choose an active staff member of this hospital' });

  if (dept.headUserId && dept.headUserId !== body.userId) {
    const prev = ctx.db.memberships.find((m) => m.hospitalId === hospitalId && m.userId === dept.headUserId);
    if (prev) {
      prev.headOfDepartmentIds = prev.headOfDepartmentIds.filter((d) => d !== departmentId);
      if (prev.headOfDepartmentIds.length === 0) prev.positions = prev.positions.filter((r) => r !== 'DEPT_HEAD');
    }
  }
  dept.headUserId = body.userId;
  if (!target.headOfDepartmentIds.includes(departmentId)) target.headOfDepartmentIds.push(departmentId);
  if (!target.positions.includes('DEPT_HEAD')) target.positions.push('DEPT_HEAD');
  audit(ctx, 'APPOINT_HEAD', 'Department', dept.id, undefined, { hospitalId });
  return dept;
}

function createDesk(ctx: MockCtx, hospitalId: string, body: CreateDeskRequest): ReceptionDeskDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  hospitalOrThrow(ctx.db, hospitalId);
  const name = body?.name?.trim() ?? '';
  if (!name) invalid({ name: 'Name is required' });
  const desk: ReceptionDeskDto = { id: uid('desk'), hospitalId, name, departmentIds: [] };
  ctx.db.desks.push(desk);
  audit(ctx, 'CREATE', 'ReceptionDesk', desk.id, undefined, { hospitalId });
  return desk;
}

function updateDesk(ctx: MockCtx, hospitalId: string, deskId: string, body: UpdateDeskRequest): ReceptionDeskDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  const desk = deskOrThrow(ctx.db, hospitalId, deskId);
  const name = body?.name?.trim() ?? '';
  if (!name) invalid({ name: 'Name is required' });
  desk.name = name;
  audit(ctx, 'UPDATE', 'ReceptionDesk', desk.id, undefined, { hospitalId });
  return desk;
}

/** The head sets which of their own departments the desk serves; links to departments they do not head are never changed. */
function setDeskDepartments(ctx: MockCtx, hospitalId: string, deskId: string, body: SetDeskDepartmentsRequest): ReceptionDeskDto {
  requirePositionIn(ctx, hospitalId, 'DEPT_HEAD');
  const desk = deskOrThrow(ctx.db, hospitalId, deskId);
  if (!Array.isArray(body?.departmentIds)) invalid({ departmentIds: 'Departments are required' });
  const own = new Set(ctx.session?.memberships.find((m) => m.hospitalId === hospitalId)?.headOfDepartmentIds ?? []);
  const requested = new Set(body.departmentIds);
  for (const id of requested) {
    if (!own.has(id) && !desk.departmentIds.includes(id)) fail(403, 'FORBIDDEN', 'You can only link departments you head');
  }
  const kept = desk.departmentIds.filter((d) => !own.has(d));
  const mine = [...own].filter((d) => requested.has(d) && ctx.db.departments.some((x) => x.id === d && x.hospitalId === hospitalId));
  // keep the existing order of the untouched links, then own links in the order given
  const ownInOrder = body.departmentIds.filter((d, i, a) => mine.includes(d) && a.indexOf(d) === i);
  desk.departmentIds = [...kept, ...ownInOrder];
  audit(ctx, 'UPDATE', 'ReceptionDesk', desk.id, undefined, { hospitalId });
  return desk;
}

function checkPositions(positions: Position[] | undefined, allowKept: Position[] = []): Record<string, string> {
  if (!Array.isArray(positions) || positions.length === 0) return { positions: 'Choose at least one position' };
  if (positions.some((r) => r === 'DEPT_HEAD' && !allowKept.includes('DEPT_HEAD'))) fail(403, 'FORBIDDEN', 'Department heads are appointed per department (appointHead)');
  if (positions.some((r) => !ASSIGNABLE_POSITIONS.includes(r) && !allowKept.includes(r))) return { positions: 'This position cannot be given here' };
  return {};
}

function validateDesks(db: MockDb, hospitalId: string, deskIds: string[]): string | undefined {
  if (!Array.isArray(deskIds)) return 'Desks are required';
  if (deskIds.some((d) => !db.desks.some((x) => x.id === d && x.hospitalId === hospitalId))) return 'Every desk must belong to this hospital';
  return undefined;
}

/** A doctor login needs the doctor APPROVED at this hospital, with an assignment (active or not) here. */
function doctorLinkError(db: MockDb, hospitalId: string, profileId: string | undefined): string | undefined {
  const profile = db.doctorProfiles.find((p) => p.id === profileId);
  if (!profile) return 'Choose an existing doctor profile';
  if (!approvedAt(db, profile.id, hospitalId)) return 'The doctor must be approved at this hospital';
  if (!db.assignments.some((a) => a.doctorProfileId === profile.id && a.hospitalId === hospitalId)) return 'The doctor is not assigned to a department of this hospital';
  return undefined;
}

/** A doctor whose profile already has a login gets a membership here on that login; its password is never touched. */
function attachDoctor(ctx: MockCtx, hospitalId: string, body: CreateStaffRequest): CreateStaffResultDto | undefined {
  if (!body?.positions?.includes('DOCTOR') || !body.doctorProfileId) return undefined;
  const existing = ctx.db.memberships.find((m) => m.doctorProfileId === body.doctorProfileId && m.positions.includes('DOCTOR'));
  if (!existing) return undefined;
  const errors: Record<string, string> = {};
  const docError = doctorLinkError(ctx.db, hospitalId, body.doctorProfileId);
  if (docError) errors.doctorProfileId = docError;
  if (ctx.db.memberships.some((m) => m.userId === existing.userId && m.hospitalId === hospitalId)) errors.doctorProfileId = 'This doctor already has a login in this hospital';
  const positions = [...new Set(body.positions)];
  if (positions.some((r) => r !== 'DOCTOR' && r !== 'PHARMACIST')) errors.positions = 'This position cannot be given here';
  if (Object.keys(errors).length > 0) invalid(errors);
  const user = ctx.db.users.find((u) => u.id === existing.userId) as MockUser;
  const membership: MockMembership = { userId: user.id, hospitalId, positions, deskIds: [], headOfDepartmentIds: [], doctorProfileId: body.doctorProfileId };
  ctx.db.memberships.push(membership);
  audit(ctx, 'CREATE', 'Staff', user.id, undefined, { hospitalId });
  return { staff: toStaffDto(membership, user), created: false };
}

function createStaff(ctx: MockCtx, hospitalId: string, body: CreateStaffRequest): CreateStaffResultDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  hospitalOrThrow(ctx.db, hospitalId);
  const attached = attachDoctor(ctx, hospitalId, body);
  if (attached) return attached;
  const errors: Record<string, string> = { ...checkPositions(body?.positions) };
  if (!body?.name?.trim()) errors.name = 'Name is required';
  if (!body?.password || body.password.length < 6) errors.password = 'Password must be at least 6 characters';
  const email = checkEmail(body?.email, 'email', errors);
  if (!errors.email && emailTaken(ctx.db, email)) errors.email = 'This email is already used';
  const address = checkAddress(body?.address, 'address', errors);
  const deskIds = body?.deskIds ?? [];
  const deskError = validateDesks(ctx.db, hospitalId, deskIds);
  if (deskError) errors.deskIds = deskError;
  else if (deskIds.length > 0 && !body.positions?.includes('RECEPTIONIST')) errors.deskIds = 'Only receptionists work at desks';
  if (body?.positions?.includes('DOCTOR')) {
    const docError = doctorLinkError(ctx.db, hospitalId, body.doctorProfileId);
    if (docError) errors.doctorProfileId = docError;
  } else if (body?.doctorProfileId) errors.doctorProfileId = 'Only doctors have a doctor profile';
  if (Object.keys(errors).length > 0) invalid(errors);

  const user: MockUser = { id: uid('usr'), name: body.name.trim(), password: body.password, email, address, kind: 'STAFF', globalPositions: [], active: true };
  if (body.phone?.trim()) user.phone = body.phone.trim();
  const membership: MockMembership = { userId: user.id, hospitalId, positions: [...new Set(body.positions)], deskIds: [...new Set(deskIds)], headOfDepartmentIds: [] };
  if (body.doctorProfileId) membership.doctorProfileId = body.doctorProfileId;
  ctx.db.users.push(user);
  ctx.db.memberships.push(membership);
  audit(ctx, 'CREATE', 'Staff', user.id, undefined, { hospitalId });
  return { staff: toStaffDto(membership, user), created: true };
}

function updateStaff(ctx: MockCtx, hospitalId: string, userId: string, body: UpdateStaffRequest): StaffDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  const { user, membership } = membershipOrThrow(ctx.db, hospitalId, userId);
  const heads = membership.headOfDepartmentIds.length > 0;
  let positions: Position[] | undefined;
  if (body?.positions !== undefined) {
    // DEPT_HEAD may stay on someone who already holds it, but is never granted here.
    const errors = checkPositions(body.positions, membership.positions.includes('DEPT_HEAD') ? ['DEPT_HEAD'] : []);
    if (Object.keys(errors).length > 0) invalid(errors);
    positions = [...new Set<Position>([...body.positions, ...(heads ? (['DEPT_HEAD'] as Position[]) : [])])];
  }
  const errors: Record<string, string> = {};
  if (body?.name !== undefined && !body.name.trim()) errors.name = 'Name is required';
  const email = body?.email !== undefined ? checkEmail(body.email, 'email', errors) : undefined;
  if (email && !errors.email && emailTaken(ctx.db, email, user.id)) errors.email = 'This email is already used';
  const address = body?.address !== undefined ? checkAddress(body.address, 'address', errors) : undefined;
  if (Object.keys(errors).length > 0) invalid(errors);
  if (positions?.includes('DOCTOR') && !membership.doctorProfileId) invalid({ positions: 'A doctor needs a doctor profile; create the login with one' });
  if (positions) {
    membership.positions = positions;
    if (!positions.includes('RECEPTIONIST')) membership.deskIds = [];
  }
  if (body?.name !== undefined) user.name = body.name.trim();
  if (email !== undefined) user.email = email;
  if (address) user.address = address;
  if (body?.phone !== undefined) {
    if (body.phone.trim()) user.phone = body.phone.trim();
    else delete user.phone;
  }
  if (body?.active !== undefined) membership.active = body.active;
  audit(ctx, 'UPDATE', 'Staff', user.id, undefined, { hospitalId });
  return toStaffDto(membership, user);
}

function assignDesks(ctx: MockCtx, hospitalId: string, userId: string, body: AssignDesksRequest): StaffDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  const { user, membership } = membershipOrThrow(ctx.db, hospitalId, userId);
  const deskError = validateDesks(ctx.db, hospitalId, body?.deskIds);
  if (deskError) invalid({ deskIds: deskError });
  if (!membership.positions.includes('RECEPTIONIST')) invalid({ userId: 'Only receptionists work at desks' });
  membership.deskIds = [...new Set(body.deskIds)];
  audit(ctx, 'UPDATE', 'Staff', user.id, undefined, { hospitalId });
  return toStaffDto(membership, user);
}

export const hospitalHandlers = {
  'hospital.create': defineHandler((ctx, req) => create(ctx, req.body as CreateHospitalRequest)),
  'hospital.update': defineHandler((ctx, req) => update(ctx, req.params.hospitalId, req.body as UpdateHospitalRequest)),
  'hospital.list': defineHandler((ctx) => ctx.db.hospitals),
  'hospital.get': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    return hospitalOrThrow(ctx.db, req.params.hospitalId);
  }),
  'hospital.updateSettings': defineHandler((ctx, req) => updateSettings(ctx, req.params.hospitalId, req.body as UpdateHospitalSettingsRequest)),
  'hospital.listDepartments': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    hospitalOrThrow(ctx.db, req.params.hospitalId);
    return ctx.db.departments.filter((d) => d.hospitalId === req.params.hospitalId);
  }),
  'hospital.createDepartment': defineHandler((ctx, req) => createDepartment(ctx, req.params.hospitalId, req.body as CreateDepartmentRequest)),
  'hospital.appointHead': defineHandler((ctx, req) => appointHead(ctx, req.params.hospitalId, req.params.departmentId, req.body as AppointHeadRequest)),
  'hospital.listDesks': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    hospitalOrThrow(ctx.db, req.params.hospitalId);
    return ctx.db.desks.filter((d) => d.hospitalId === req.params.hospitalId);
  }),
  'hospital.createDesk': defineHandler((ctx, req) => createDesk(ctx, req.params.hospitalId, req.body as CreateDeskRequest)),
  'hospital.updateDesk': defineHandler((ctx, req) => updateDesk(ctx, req.params.hospitalId, req.params.deskId, req.body as UpdateDeskRequest)),
  'hospital.setDeskDepartments': defineHandler((ctx, req) => setDeskDepartments(ctx, req.params.hospitalId, req.params.deskId, req.body as SetDeskDepartmentsRequest)),
  'hospital.listStaff': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    hospitalOrThrow(ctx.db, req.params.hospitalId);
    return ctx.db.memberships.filter((m) => m.hospitalId === req.params.hospitalId).map((m) => staffDto(ctx.db, m.hospitalId, m.userId));
  }),
  'hospital.createStaff': defineHandler((ctx, req) => createStaff(ctx, req.params.hospitalId, req.body as CreateStaffRequest)),
  'hospital.updateStaff': defineHandler((ctx, req) => updateStaff(ctx, req.params.hospitalId, req.params.userId, req.body as UpdateStaffRequest)),
  'hospital.assignDesks': defineHandler((ctx, req) => assignDesks(ctx, req.params.hospitalId, req.params.userId, req.body as AssignDesksRequest)),
};
