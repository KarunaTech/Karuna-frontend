// Mock handlers: doctors. The client admin adds and edits doctors, schedules and leave, and approves them for the hospital;
// department heads only read; the platform admin reads every doctor and may edit profiles.
import type {
  AddLeaveRequest,
  CreateDoctorProfileRequest,
  DepartmentDoctorDto,
  DepartmentDto,
  DoctorApprovalDto,
  DoctorAssignmentDto,
  DoctorLeaveDto,
  DoctorOverviewDto,
  DoctorProfileDto,
  DoctorProfileQuery,
  HospitalDoctorDto,
  HospitalDoctorQuery,
  LinkDoctorRequest,
  OkDto,
  ReviewDoctorRequest,
  UpdateDoctorProfileRequest,
  UpsertAssignmentRequest,
  Weekday,
} from '../../dto';
import { approvalAt } from '../approval';
import { audit } from '../audit';
import { paginate } from '../paging';
import { defineHandler, fail, invalid, requireHospital, requirePositionIn, positionsOf } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import type { MockDb } from '../db';
import { visibleDepartmentIds } from './hospital';

const WEEKDAYS: Weekday[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const norm = (s: string | undefined) => s?.trim() ?? '';

function departmentOrThrow(db: MockDb, departmentId: string): DepartmentDto {
  const d = db.departments.find((x) => x.id === departmentId);
  if (!d) fail(404, 'NOT_FOUND', 'Department not found');
  return d;
}

function profileOrThrow(db: MockDb, id: string): DoctorProfileDto {
  const p = db.doctorProfiles.find((x) => x.id === id);
  if (!p) fail(404, 'NOT_FOUND', 'Doctor profile not found');
  return p;
}

/** The caller must be client admin of the department's hospital (R8: the hospital comes from the department). */
function requireClientAdminOf(ctx: MockCtx, departmentId: string): DepartmentDto {
  const dept = departmentOrThrow(ctx.db, departmentId);
  requirePositionIn(ctx, dept.hospitalId, 'CLIENT_ADMIN');
  return dept;
}

/** Hospitals where the caller is client admin. */
function adminHospitalIds(ctx: MockCtx): Set<string> {
  return new Set((ctx.session?.memberships ?? []).filter((m) => m.positions.includes('CLIENT_ADMIN')).map((m) => m.hospitalId));
}

/** A client admin may edit a profile that has an assignment in their hospital. */
function requireProfileOfClientAdmin(ctx: MockCtx, profileId: string): DoctorProfileDto {
  const profile = profileOrThrow(ctx.db, profileId);
  const mine = adminHospitalIds(ctx);
  if (mine.size === 0) fail(403, 'FORBIDDEN', 'Your position may not do this');
  if (!ctx.db.assignments.some((a) => a.doctorProfileId === profileId && mine.has(a.hospitalId))) fail(403, 'FORBIDDEN', 'This doctor does not work at your hospital');
  return profile;
}

/** Gets the doctor's approval at the hospital. A doctor the client admin adds has no approval there yet and is APPROVED at once: the client admin is the approver. */
function ensureApproval(ctx: MockCtx, profileId: string, hospitalId: string): DoctorApprovalDto {
  const found = approvalAt(ctx.db, profileId, hospitalId);
  if (found) return found;
  const approval: DoctorApprovalDto = { doctorProfileId: profileId, hospitalId, status: 'APPROVED' };
  ctx.db.doctorApprovals.push(approval);
  return approval;
}

function emptyAssignment(profileId: string, dept: DepartmentDto): DoctorAssignmentDto {
  return {
    id: uid('as'),
    doctorProfileId: profileId,
    hospitalId: dept.hospitalId,
    departmentId: dept.id,
    feePaisa: 0,
    mode: 'SLOT',
    schedule: { days: [] },
    active: false,
  };
}

function licenseTaken(db: MockDb, license: string, exceptId?: string): boolean {
  return db.doctorProfiles.some((p) => p.id !== exceptId && p.licenseNumber.trim().toLowerCase() === license.toLowerCase());
}

function validateProfileBody(body: CreateDoctorProfileRequest | UpdateDoctorProfileRequest | undefined): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!norm(body?.name)) errors.name = 'Name is required';
  if (!norm(body?.licenseNumber)) errors.licenseNumber = 'License number is required';
  if (!norm(body?.qualifications)) errors.qualifications = 'Qualifications are required';
  return errors;
}

function createProfile(ctx: MockCtx, departmentId: string, body: CreateDoctorProfileRequest): DepartmentDoctorDto {
  const dept = requireClientAdminOf(ctx, departmentId);
  const errors = validateProfileBody(body);
  const license = norm(body?.licenseNumber);
  const duplicate = license !== '' && licenseTaken(ctx.db, license);
  if (duplicate) errors.licenseNumber = 'A doctor with this license number already exists';
  if (Object.keys(errors).length > 0) invalid(errors, duplicate ? 'A doctor with this license number already exists: find the profile by license number and link it instead' : undefined);

  const profile: DoctorProfileDto = { id: uid('dp'), name: norm(body.name), licenseNumber: license, qualifications: norm(body.qualifications), tier: 'STANDARD' };
  if (norm(body.specialty)) profile.specialty = norm(body.specialty);
  if (norm(body.photoUrl)) profile.photoUrl = norm(body.photoUrl);
  const assignment = emptyAssignment(profile.id, dept);
  ctx.db.doctorProfiles.push(profile);
  ctx.db.assignments.push(assignment);
  const approval = ensureApproval(ctx, profile.id, dept.hospitalId);
  audit(ctx, 'CREATE', 'DoctorProfile', profile.id, undefined, { hospitalId: dept.hospitalId });
  audit(ctx, 'CREATE', 'DoctorAssignment', assignment.id, undefined, { hospitalId: dept.hospitalId });
  return { profile, approval, assignment };
}

function linkExisting(ctx: MockCtx, departmentId: string, body: LinkDoctorRequest): DepartmentDoctorDto {
  const dept = requireClientAdminOf(ctx, departmentId);
  const profile = profileOrThrow(ctx.db, body?.doctorProfileId);
  if (ctx.db.assignments.some((a) => a.doctorProfileId === profile.id && a.hospitalId === dept.hospitalId && a.departmentId === dept.id)) {
    invalid({ doctorProfileId: 'This doctor is already in the department' });
  }
  const assignment = emptyAssignment(profile.id, dept);
  ctx.db.assignments.push(assignment);
  const approval = ensureApproval(ctx, profile.id, dept.hospitalId);
  audit(ctx, 'CREATE', 'DoctorAssignment', assignment.id, undefined, { hospitalId: dept.hospitalId });
  return { profile, approval, assignment };
}

function isPlatformAdmin(ctx: MockCtx): boolean {
  return !!ctx.session?.user.globalPositions?.includes('PLATFORM_ADMIN');
}

function overviewOf(db: MockDb, profile: DoctorProfileDto): DoctorOverviewDto {
  return {
    profile,
    approvals: db.doctorApprovals.filter((a) => a.doctorProfileId === profile.id),
    assignments: db.assignments.filter((a) => a.doctorProfileId === profile.id),
  };
}

function listProfiles(db: MockDb, query: DoctorProfileQuery | undefined) {
  const q = (query?.q ?? '').trim().toLowerCase();
  const rows = db.doctorProfiles
    .filter((p) => !q || `${p.name} ${p.licenseNumber} ${p.specialty ?? ''}`.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => overviewOf(db, p));
  return paginate(rows, query);
}

/** The platform admin may edit any profile; a client admin one that works at their hospital. */
function updateProfile(ctx: MockCtx, profileId: string, body: UpdateDoctorProfileRequest): DoctorProfileDto {
  const platform = isPlatformAdmin(ctx);
  const profile = platform ? profileOrThrow(ctx.db, profileId) : requireProfileOfClientAdmin(ctx, profileId);
  const errors = validateProfileBody(body);
  const license = norm(body?.licenseNumber);
  if (license && licenseTaken(ctx.db, license, profile.id)) errors.licenseNumber = 'Another doctor already has this license number';
  if (Object.keys(errors).length > 0) invalid(errors);

  const next = { name: norm(body.name), licenseNumber: license, qualifications: norm(body.qualifications), photoUrl: norm(body.photoUrl) };
  const identityChanged = next.name !== profile.name || next.licenseNumber !== profile.licenseNumber || next.qualifications !== profile.qualifications || next.photoUrl !== norm(profile.photoUrl);
  profile.name = next.name;
  profile.licenseNumber = next.licenseNumber;
  profile.qualifications = next.qualifications;
  if (next.photoUrl) profile.photoUrl = next.photoUrl;
  else delete profile.photoUrl;
  if (norm(body.specialty)) profile.specialty = norm(body.specialty);
  else delete profile.specialty;

  audit(ctx, 'UPDATE', 'DoctorProfile', profile.id, undefined);
  // The identity other hospitals approved has changed: each of them reviews it again. The editing client admin's own
  // hospital stays approved (they made the change); a platform admin edit sends every hospital back.
  if (identityChanged) {
    const own = platform ? new Set<string>() : adminHospitalIds(ctx);
    for (const approval of ctx.db.doctorApprovals.filter((a) => a.doctorProfileId === profile.id && a.status === 'APPROVED' && !own.has(a.hospitalId))) {
      approval.status = 'PENDING';
      delete approval.reviewNote;
      audit(ctx, 'REAPPROVAL', 'DoctorProfile', profile.id, undefined, { hospitalId: approval.hospitalId });
    }
  }
  return profile;
}

function review(ctx: MockCtx, hospitalId: string, profileId: string, body: ReviewDoctorRequest): DoctorApprovalDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  profileOrThrow(ctx.db, profileId);
  const approval = approvalAt(ctx.db, profileId, hospitalId);
  if (!approval) fail(404, 'NOT_FOUND', 'This doctor is not assigned to your hospital');
  const note = norm(body?.note);
  switch (body?.decision) {
    case 'APPROVE':
      if (approval.status === 'APPROVED') invalid({ status: 'This doctor is already approved' });
      approval.status = 'APPROVED';
      delete approval.reviewNote;
      break;
    case 'REJECT':
      if (!note) invalid({ note: 'A note is required when rejecting' });
      if (approval.status !== 'PENDING' && approval.status !== 'DRAFT') invalid({ status: 'Only a pending or draft doctor can be rejected' });
      approval.status = 'REJECTED';
      approval.reviewNote = note;
      break;
    case 'SUSPEND':
      if (!note) invalid({ note: 'A note is required when suspending' });
      if (approval.status !== 'APPROVED') invalid({ status: 'Only an approved doctor can be suspended' });
      approval.status = 'SUSPENDED';
      approval.reviewNote = note;
      break;
    default:
      invalid({ decision: 'Choose approve, reject or suspend' });
  }
  audit(ctx, 'REVIEW', 'DoctorProfile', profileId, undefined, { hospitalId });
  return approval;
}

/** Time the doctor entered this hospital's queue: its last submit or re-approval here (seed doctors have none and come first). */
function queuedAt(db: MockDb, profileId: string, hospitalId: string): string {
  const rows = db.auditLogs.filter((a) => a.entity === 'DoctorProfile' && a.entityId === profileId && a.hospitalId === hospitalId && (a.action === 'SUBMIT' || a.action === 'REAPPROVAL'));
  return rows.length === 0 ? '' : rows[rows.length - 1].at;
}

function hospitalDoctors(ctx: MockCtx, hospitalId: string, query: HospitalDoctorQuery | undefined): HospitalDoctorDto[] {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'CLIENT_ADMIN');
  return ctx.db.doctorApprovals
    .filter((a) => a.hospitalId === hospitalId && (!query?.status || a.status === query.status))
    .map((approval) => ({
      profile: profileOrThrow(ctx.db, approval.doctorProfileId),
      approval,
      assignments: ctx.db.assignments.filter((x) => x.doctorProfileId === approval.doctorProfileId && x.hospitalId === hospitalId),
      at: approval.status === 'PENDING' ? queuedAt(ctx.db, approval.doctorProfileId, hospitalId) : '',
    }))
    .sort((a, b) => (a.approval.status === 'PENDING' && b.approval.status === 'PENDING' ? a.at.localeCompare(b.at) : a.profile.name.localeCompare(b.profile.name)))
    .map(({ profile, approval, assignments }) => ({ profile, approval, assignments }));
}

function validateAssignment(body: UpsertAssignmentRequest | undefined): void {
  const errors: Record<string, string> = {};
  if (!Number.isInteger(body?.feePaisa) || (body?.feePaisa as number) < 0) errors.feePaisa = 'Fee must be a whole number of paisa, 0 or more';
  if (body?.mode !== 'SLOT' && body?.mode !== 'TOKEN') errors.mode = 'Choose slot or token booking';
  if (typeof body?.active !== 'boolean') errors.active = 'Active is required';
  const days = body?.schedule?.days;
  if (!Array.isArray(days)) errors.schedule = 'Schedule is required';
  else {
    const seen = new Set<string>();
    for (const day of days) {
      if (!WEEKDAYS.includes(day.weekday) || seen.has(day.weekday) || !Array.isArray(day.sessions)) errors.schedule = 'Each weekday may appear once, with its sessions';
      seen.add(day.weekday);
      for (const s of Array.isArray(day.sessions) ? day.sessions : []) {
        if (!HHMM.test(s.start) || !HHMM.test(s.end) || s.start >= s.end) errors.schedule = 'Sessions need a start time before the end time (HH:MM)';
        else if (body?.mode === 'SLOT' && !(Number.isInteger(s.slotMinutes) && (s.slotMinutes as number) > 0)) errors.schedule = 'Slot sessions need slot minutes';
        else if (body?.mode === 'TOKEN' && !(Number.isInteger(s.tokenLimit) && (s.tokenLimit as number) > 0)) errors.schedule = 'Token sessions need a token limit';
      }
    }
  }
  if (Object.keys(errors).length > 0) invalid(errors);
}

/** Fee, mode, schedule and active flag; changes go live at once and never touch the profile status. */
function upsertAssignment(ctx: MockCtx, departmentId: string, profileId: string, body: UpsertAssignmentRequest): DoctorAssignmentDto {
  const dept = requireClientAdminOf(ctx, departmentId);
  profileOrThrow(ctx.db, profileId);
  let assignment = ctx.db.assignments.find((a) => a.doctorProfileId === profileId && a.departmentId === departmentId);
  if (!assignment) fail(404, 'NOT_FOUND', 'This doctor is not in the department; add or link the doctor first');
  validateAssignment(body);
  assignment.feePaisa = body.feePaisa;
  assignment.mode = body.mode;
  assignment.active = body.active;
  assignment.schedule = { days: body.schedule.days.map((d) => ({ weekday: d.weekday, sessions: d.sessions.map((s) => ({ ...s })) })) };
  audit(ctx, 'UPDATE', 'DoctorAssignment', assignment.id, undefined, { hospitalId: dept.hospitalId });
  return assignment;
}

function listForDepartment(ctx: MockCtx, departmentId: string): DepartmentDoctorDto[] {
  const dept = departmentOrThrow(ctx.db, departmentId);
  requirePositionIn(ctx, dept.hospitalId, 'CLIENT_ADMIN', 'DEPT_HEAD', 'RECEPTIONIST');
  const here = positionsOf(ctx, dept.hospitalId);
  if (!here.has('CLIENT_ADMIN') && !here.has('DEPT_HEAD') && !visibleDepartmentIds(ctx.db, ctx.session?.user.id ?? '', dept.hospitalId).includes(departmentId)) {
    fail(403, 'FORBIDDEN', 'This department is not served by your desks');
  }
  return ctx.db.assignments
    .filter((a) => a.departmentId === departmentId)
    .map((assignment) => ({
      profile: profileOrThrow(ctx.db, assignment.doctorProfileId),
      approval: approvalAt(ctx.db, assignment.doctorProfileId, dept.hospitalId) ?? { doctorProfileId: assignment.doctorProfileId, hospitalId: dept.hospitalId, status: 'DRAFT' },
      assignment,
    }));
}

/** Hospitals where the caller works with one of `positions`. */
function hospitalsWith(ctx: MockCtx, ...positions: string[]): Set<string> {
  return new Set((ctx.session?.memberships ?? []).filter((m) => m.positions.some((r) => positions.includes(r))).map((m) => m.hospitalId));
}

/** Own profile id when the caller is this doctor. */
function isOwnProfile(ctx: MockCtx, profileId: string): boolean {
  return (ctx.session?.memberships ?? []).some((m) => m.positions.includes('DOCTOR') && m.doctorProfileId === profileId);
}

function listAssignments(ctx: MockCtx, profileId: string): DoctorAssignmentDto[] {
  profileOrThrow(ctx.db, profileId);
  const all = ctx.db.assignments.filter((a) => a.doctorProfileId === profileId);
  if (isOwnProfile(ctx, profileId)) return all;
  const mine = hospitalsWith(ctx, 'CLIENT_ADMIN', 'DEPT_HEAD');
  if (mine.size === 0) fail(403, 'FORBIDDEN', 'Your position may not do this');
  return all.filter((a) => mine.has(a.hospitalId));
}

function listLeaves(ctx: MockCtx, profileId: string): DoctorLeaveDto[] {
  profileOrThrow(ctx.db, profileId);
  const all = ctx.db.leaves.filter((l) => l.doctorProfileId === profileId);
  if (isOwnProfile(ctx, profileId) || positionsOf(ctx).has('PLATFORM_ADMIN')) return all;
  const mine = hospitalsWith(ctx, 'CLIENT_ADMIN', 'DEPT_HEAD');
  if (mine.size === 0) fail(403, 'FORBIDDEN', 'Your position may not do this');
  return all.filter((l) => mine.has(l.hospitalId));
}

/** The caller must be client admin of `hospitalId`, where the doctor has an assignment. */
function requireAdminOfDoctorIn(ctx: MockCtx, hospitalId: string, profileId: string): void {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  if (!ctx.db.assignments.some((a) => a.doctorProfileId === profileId && a.hospitalId === hospitalId)) {
    fail(403, 'FORBIDDEN', 'This doctor does not work at your hospital');
  }
}

function addLeave(ctx: MockCtx, hospitalId: string, profileId: string, body: AddLeaveRequest): DoctorLeaveDto {
  requireHospital(ctx, hospitalId);
  if (!ctx.db.hospitals.some((h) => h.id === hospitalId)) fail(404, 'NOT_FOUND', 'Hospital not found');
  profileOrThrow(ctx.db, profileId);
  requireAdminOfDoctorIn(ctx, hospitalId, profileId);
  const errors: Record<string, string> = {};
  if (!DATE.test(body?.date ?? '') || Number.isNaN(Date.parse(`${body.date}T00:00:00Z`))) errors.date = 'Enter a date as YYYY-MM-DD';
  else if (ctx.db.leaves.some((l) => l.doctorProfileId === profileId && l.hospitalId === hospitalId && l.date === body.date)) errors.date = 'This day is already marked as leave';
  if (!norm(body?.reason)) errors.reason = 'Reason is required';
  if (Object.keys(errors).length > 0) invalid(errors);
  const leave: DoctorLeaveDto = { id: uid('lv'), doctorProfileId: profileId, hospitalId, date: body.date, reason: norm(body.reason) };
  ctx.db.leaves.push(leave);
  audit(ctx, 'CREATE', 'DoctorLeave', leave.id, undefined);
  return leave;
}

function removeLeave(ctx: MockCtx, leaveId: string): OkDto {
  const leave = ctx.db.leaves.find((l) => l.id === leaveId);
  if (!leave) fail(404, 'NOT_FOUND', 'Leave not found');
  requireAdminOfDoctorIn(ctx, leave.hospitalId, leave.doctorProfileId);
  ctx.db.leaves = ctx.db.leaves.filter((l) => l.id !== leaveId);
  audit(ctx, 'DELETE', 'DoctorLeave', leave.id, undefined, { hospitalId: leave.hospitalId });
  return { ok: true };
}

export const doctorHandlers = {
  'doctor.listForDepartment': defineHandler((ctx, req) => listForDepartment(ctx, req.params.departmentId)),
  'doctor.createProfile': defineHandler((ctx, req) => createProfile(ctx, req.params.departmentId, req.body as CreateDoctorProfileRequest)),
  'doctor.linkExisting': defineHandler((ctx, req) => linkExisting(ctx, req.params.departmentId, req.body as LinkDoctorRequest)),
  'doctor.upsertAssignment': defineHandler((ctx, req) => upsertAssignment(ctx, req.params.departmentId, req.params.doctorProfileId, req.body as UpsertAssignmentRequest)),
  'doctor.getProfile': defineHandler((ctx, req) => profileOrThrow(ctx.db, req.params.doctorProfileId)),
  'doctor.findByLicense': defineHandler((ctx, req) => {
    const license = norm(req.params.licenseNumber).toLowerCase();
    const p = ctx.db.doctorProfiles.find((x) => x.licenseNumber.trim().toLowerCase() === license);
    if (!p) fail(404, 'NOT_FOUND', 'No doctor with this license number');
    return p;
  }),
  'doctor.listProfiles': defineHandler((ctx, req) => listProfiles(ctx.db, req.query as DoctorProfileQuery | undefined)),
  'doctor.overview': defineHandler((ctx, req) => overviewOf(ctx.db, profileOrThrow(ctx.db, req.params.doctorProfileId))),
  'doctor.updateProfile': defineHandler((ctx, req) => updateProfile(ctx, req.params.doctorProfileId, req.body as UpdateDoctorProfileRequest)),
  'doctor.hospitalDoctors': defineHandler((ctx, req) => hospitalDoctors(ctx, req.params.hospitalId, req.query as HospitalDoctorQuery | undefined)),
  'doctor.review': defineHandler((ctx, req) => review(ctx, req.params.hospitalId, req.params.doctorProfileId, req.body as ReviewDoctorRequest)),
  'doctor.listAssignments': defineHandler((ctx, req) => listAssignments(ctx, req.params.doctorProfileId)),
  'doctor.listLeaves': defineHandler((ctx, req) => listLeaves(ctx, req.params.doctorProfileId)),
  'doctor.addLeave': defineHandler((ctx, req) => addLeave(ctx, req.params.hospitalId, req.params.doctorProfileId, req.body as AddLeaveRequest)),
  'doctor.removeLeave': defineHandler((ctx, req) => removeLeave(ctx, req.params.leaveId)),
};
