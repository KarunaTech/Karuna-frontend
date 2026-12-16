import { NEW_PATIENT_NAME } from '../../dto';
import type { OkDto, OtpSentDto, PatientDto, PatientOtpRequest, PatientOtpVerifyRequest, SessionDto, StaffLoginRequest } from '../../dto';
import { BRAND } from '../../lib/brand';
import { audit } from '../audit';
import { buildSession, defineHandler, fail, hasWorkplace, invalid, refuse, requireSession } from '../ctx';
import type { MockCtx } from '../ctx';
import { membershipActive, newToken, uid } from '../db';
import type { MockDb, MockUser } from '../db';

/** The mock SMS code; always this value. */
export const MOCK_OTP = '123456';
const OTP_MINUTES = 5;
const PHONE = /^\d{10}$/;

function startSession(ctx: MockCtx, user: MockUser, activeHospitalId?: string, deviceId?: string): SessionDto {
  const token = newToken();
  ctx.db.sessions.push({ token, userId: user.id, deviceId, activeHospitalId, createdAt: ctx.now().toISOString() });
  return buildSession(ctx.db, user, token, activeHospitalId);
}

/** Device rule for staff (spec §3 rule 13): the device must be an ACTIVE device that lists the user. */
function checkDevice(ctx: MockCtx, user: MockUser, deviceId: string): string | undefined {
  const records = ctx.db.devices.filter((d) => d.id === deviceId);
  // A block anywhere blocks the browser everywhere.
  const blocked = records.some((d) => d.status === 'BLOCKED');
  const isPlatform = user.globalPositions.includes('PLATFORM_ADMIN');
  const active = blocked ? undefined : records.find((d) => d.status === 'ACTIVE' && d.userIds.includes(user.id) && (isPlatform || worksAt(ctx.db, user.id, d.hospitalId)));
  if (active) return user.globalPositions.includes('PLATFORM_ADMIN') ? undefined : active.hospitalId;
  const hospitalId = ctx.db.memberships.find((m) => m.userId === user.id)?.hospitalId;
  audit(ctx, 'LOGIN_REFUSED', 'Device', deviceId, undefined, { userId: user.id, hospitalId, deviceId });
  return refuse(
    403,
    blocked ? 'DEVICE_BLOCKED' : 'DEVICE_NOT_REGISTERED',
    blocked ? 'This device is blocked' : 'This device is not registered for your account',
  );
}

function worksAt(db: MockDb, userId: string, hospitalId: string): boolean {
  return db.memberships.some((m) => m.userId === userId && m.hospitalId === hospitalId && membershipActive(m));
}

function staffLogin(ctx: MockCtx, body: StaffLoginRequest): SessionDto {
  const errors: Record<string, string> = {};
  if (!body?.username?.trim()) errors.username = 'Username is required';
  if (!body?.password) errors.password = 'Password is required';
  if (!body?.deviceId?.trim()) errors.deviceId = 'Device id is required';
  if (Object.keys(errors).length > 0) invalid(errors);

  const name = body.username.trim().toLowerCase();
  const user = ctx.db.users.find((u) => u.kind === 'STAFF' && u.username === name);
  if (!user || user.password !== body.password) fail(401, 'UNAUTHENTICATED', 'Wrong username or password');
  if (!user.active || !hasWorkplace(ctx.db, user)) fail(403, 'FORBIDDEN', 'This account is disabled');

  const hospitalId = checkDevice(ctx, user, body.deviceId);
  const session = startSession(ctx, user, hospitalId, body.deviceId);
  audit(ctx, 'LOGIN', 'Session', user.id, undefined, { userId: user.id, hospitalId, deviceId: body.deviceId });
  return session;
}

function requestOtp(ctx: MockCtx, body: PatientOtpRequest): OtpSentDto {
  if (!body?.phone || !PHONE.test(body.phone)) invalid({ phone: 'Enter a 10 digit mobile number' });
  const expiresAt = new Date(ctx.now().getTime() + OTP_MINUTES * 60000).toISOString();
  ctx.db.otps = ctx.db.otps.filter((o) => o.phone !== body.phone);
  ctx.db.otps.push({ phone: body.phone, code: MOCK_OTP, expiresAt });
  ctx.db.notifications.push({
    id: uid('ntf'),
    channel: 'SMS',
    to: body.phone,
    template: 'OTP',
    status: 'SENT',
    createdAt: ctx.now().toISOString(),
    body: `Your ${BRAND} code is ${MOCK_OTP}`,
  });
  return { phone: body.phone, expiresAt };
}

function findOrCreatePatient(db: MockDb, phone: string): MockUser {
  const existing = db.users.find((u) => u.kind === 'PATIENT' && u.phone === phone);
  if (existing) return existing;
  const patient: PatientDto = { id: uid('pt'), name: NEW_PATIENT_NAME, phone };
  db.patients.push(patient);
  const user: MockUser = { id: patient.id, name: patient.name, phone, kind: 'PATIENT', globalPositions: ['PATIENT'], active: true };
  db.users.push(user);
  return user;
}

function verifyOtp(ctx: MockCtx, body: PatientOtpVerifyRequest): SessionDto {
  const errors: Record<string, string> = {};
  if (!body?.phone || !PHONE.test(body.phone)) errors.phone = 'Enter a 10 digit mobile number';
  if (!body?.otp) errors.otp = 'Enter the code';
  if (Object.keys(errors).length > 0) invalid(errors);
  if (body.otp !== MOCK_OTP) fail(401, 'UNAUTHENTICATED', 'Wrong code');
  ctx.db.otps = ctx.db.otps.filter((o) => o.phone !== body.phone);
  const user = findOrCreatePatient(ctx.db, body.phone);
  const session = startSession(ctx, user);
  audit(ctx, 'LOGIN', 'Session', user.id, user.id, { userId: user.id });
  return session;
}

export const authHandlers = {
  'auth.staffLogin': defineHandler((ctx, req) => staffLogin(ctx, req.body as StaffLoginRequest)),
  'auth.patientRequestOtp': defineHandler((ctx, req) => requestOtp(ctx, req.body as PatientOtpRequest)),
  'auth.patientVerifyOtp': defineHandler((ctx, req) => verifyOtp(ctx, req.body as PatientOtpVerifyRequest)),
  'auth.me': defineHandler((ctx) => requireSession(ctx)),
  'auth.logout': defineHandler((ctx): OkDto => {
    const session = requireSession(ctx);
    ctx.db.sessions = ctx.db.sessions.filter((s) => s.token !== session.token);
    audit(ctx, 'LOGOUT', 'Session', session.user.id);
    return { ok: true };
  }),
};
