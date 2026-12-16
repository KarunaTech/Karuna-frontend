import type {
  CreateDeviceChangeRequest,
  SetDeviceUsersRequest,
  DeviceChangeQuery,
  DeviceChangeRequestDto,
  DeviceDto,
  DeviceQuery,
  RegisterDeviceRequest,
  ReviewDeviceChangeRequest,
} from '../../dto';
import { audit } from '../audit';
import { defineHandler, fail, invalid, requireHospital, requirePositionIn } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import type { MockDb, MockDevice, MockDeviceChange } from '../db';

function hospitalOrThrow(db: MockDb, hospitalId: string) {
  const h = db.hospitals.find((x) => x.id === hospitalId);
  if (!h) fail(404, 'NOT_FOUND', 'Hospital not found');
  return h;
}

function isMemberOf(db: MockDb, userId: string, hospitalId: string): boolean {
  return db.memberships.some((m) => m.userId === userId && m.hospitalId === hospitalId);
}

/** A user may be listed on a hospital's device if they work there; the platform admin may be listed anywhere. */
function canUseDeviceOf(db: MockDb, userId: string, hospitalId: string): boolean {
  if (isMemberOf(db, userId, hospitalId)) return true;
  return db.users.some((u) => u.id === userId && u.kind === 'STAFF' && u.globalPositions.includes('PLATFORM_ADMIN'));
}

function isBlockedAnywhere(db: MockDb, deviceId: string): boolean {
  return db.devices.some((d) => d.id === deviceId && d.status === 'BLOCKED');
}

function endSessions(db: MockDb, deviceId: string, userId?: string): void {
  db.sessions = db.sessions.filter((s) => !(s.deviceId === deviceId && (userId === undefined || s.userId === userId)));
}

function userName(db: MockDb, id: string): string {
  return db.users.find((u) => u.id === id)?.name ?? id;
}

function present(db: MockDb, d: MockDevice): DeviceDto {
  return {
    ...d,
    users: d.userIds.map((id) => {
      const u = db.users.find((x) => x.id === id);
      return { id, name: u?.name ?? id, username: u?.username ?? '' };
    }),
  };
}

function presentRequest(db: MockDb, r: MockDeviceChange): DeviceChangeRequestDto {
  return { ...r, userName: userName(db, r.userId) };
}

function listDevices(ctx: MockCtx, hospitalId: string | undefined, q?: DeviceQuery): DeviceDto[] {
  return ctx.db.devices.filter((d) => (hospitalId === undefined || d.hospitalId === hospitalId) && (!q?.status || d.status === q.status)).map((d) => present(ctx.db, d));
}

function listRequests(ctx: MockCtx, hospitalId: string | undefined, q?: DeviceChangeQuery): DeviceChangeRequestDto[] {
  return ctx.db.deviceChangeRequests
    .filter((r) => (hospitalId === undefined || r.hospitalId === hospitalId) && (!q?.status || r.status === q.status))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => presentRequest(ctx.db, r));
}

function register(ctx: MockCtx, hospitalId: string, body: RegisterDeviceRequest): DeviceDto {
  hospitalOrThrow(ctx.db, hospitalId);
  const errors: Record<string, string> = {};
  if (!body?.deviceId?.trim()) errors.deviceId = 'Device id is required';
  if (!body?.label?.trim()) errors.label = 'Label is required';
  if (!Array.isArray(body?.userIds)) errors.userIds = 'Users are required';
  else if (body.userIds.some((u) => !canUseDeviceOf(ctx.db, u, hospitalId))) errors.userIds = 'Every user must be staff of this hospital';
  if (Object.keys(errors).length > 0) invalid(errors);

  if (isBlockedAnywhere(ctx.db, body.deviceId.trim())) fail(403, 'DEVICE_BLOCKED', 'This device is blocked and cannot be registered');
  const existing = ctx.db.devices.find((d) => d.hospitalId === hospitalId && d.id === body.deviceId);
  if (existing && existing.status !== 'RETIRED') invalid({ deviceId: 'This device is already registered for the hospital' });
  const now = ctx.now().toISOString();
  let device: MockDevice;
  if (existing) {
    // A retired device may be registered again.
    existing.status = 'ACTIVE';
    existing.label = body.label.trim();
    existing.userIds = [...new Set(body.userIds)];
    existing.registeredAt = now;
    device = existing;
  } else {
    device = { id: body.deviceId.trim(), hospitalId, label: body.label.trim(), status: 'ACTIVE', registeredAt: now, userIds: [...new Set(body.userIds)] };
    ctx.db.devices.push(device);
  }
  audit(ctx, 'CREATE', 'Device', device.id, undefined, { hospitalId });
  return present(ctx.db, device);
}

/** A blocked browser is blocked for every hospital it is registered at. */
function block(ctx: MockCtx, deviceId: string): DeviceDto {
  const all = ctx.db.devices.filter((d) => d.id === deviceId);
  if (all.length === 0) fail(404, 'NOT_FOUND', 'Device not found');
  for (const d of all) {
    d.status = 'BLOCKED';
    audit(ctx, 'UPDATE', 'Device', d.id, undefined, { hospitalId: d.hospitalId });
  }
  endSessions(ctx.db, deviceId);
  return present(ctx.db, all[0]);
}

/** Lifts a block everywhere the browser was blocked (retired records stay retired). */
function unblock(ctx: MockCtx, deviceId: string): DeviceDto {
  const all = ctx.db.devices.filter((d) => d.id === deviceId);
  if (all.length === 0) fail(404, 'NOT_FOUND', 'Device not found');
  for (const d of all.filter((x) => x.status === 'BLOCKED')) {
    d.status = 'ACTIVE';
    audit(ctx, 'UNBLOCK', 'Device', d.id, undefined, { hospitalId: d.hospitalId });
  }
  return present(ctx.db, all[0]);
}

/**
 * Sets who uses a device that already exists and is ACTIVE at the hospital; never registers a machine.
 * The client admin may only list members of their hospital; platform admins already on the device stay.
 */
function setUsers(ctx: MockCtx, hospitalId: string, deviceId: string, body: SetDeviceUsersRequest): DeviceDto {
  const session = requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN', 'PLATFORM_ADMIN');
  const device = ctx.db.devices.find((d) => d.hospitalId === hospitalId && d.id === deviceId);
  if (!device) fail(404, 'NOT_FOUND', 'Device not found');
  if (device.status !== 'ACTIVE') fail(403, 'FORBIDDEN', 'Only an active device can be changed');
  if (!Array.isArray(body?.userIds)) invalid({ userIds: 'Users are required' });
  const members = new Set(ctx.db.memberships.filter((m) => m.hospitalId === hospitalId).map((m) => m.userId));
  const platform = session.user.globalPositions?.includes('PLATFORM_ADMIN') ?? false;
  if (body.userIds.some((u) => (platform ? !canUseDeviceOf(ctx.db, u, hospitalId) : !members.has(u)))) invalid({ userIds: 'Every user must be staff of this hospital' });
  // Platform admins listed on the device are not the client admin's to remove.
  const kept = platform ? [] : device.userIds.filter((u) => !members.has(u));
  const next = [...new Set([...body.userIds, ...kept])];
  for (const removed of device.userIds.filter((u) => !next.includes(u))) endSessions(ctx.db, deviceId, removed);
  device.userIds = next;
  audit(ctx, 'UPDATE', 'Device', device.id, undefined, { hospitalId });
  return present(ctx.db, device);
}

function requestChange(ctx: MockCtx, hospitalId: string, body: CreateDeviceChangeRequest): DeviceChangeRequestDto {
  requireHospital(ctx, hospitalId);
  hospitalOrThrow(ctx.db, hospitalId);
  const errors: Record<string, string> = {};
  if (!body?.userId) errors.userId = 'Staff member is required';
  else if (!isMemberOf(ctx.db, body.userId, hospitalId)) errors.userId = 'Not a staff member of this hospital';
  if (!body?.oldDeviceId) errors.oldDeviceId = 'Old device is required';
  if (!body?.newDeviceId?.trim()) errors.newDeviceId = 'New device id is required';
  if (!body?.newDeviceLabel?.trim()) errors.newDeviceLabel = 'New device label is required';
  if (!body?.reason?.trim()) errors.reason = 'Reason is required';
  if (Object.keys(errors).length > 0) invalid(errors);

  const old = ctx.db.devices.find((d) => d.hospitalId === hospitalId && d.id === body.oldDeviceId && d.userIds.includes(body.userId));
  if (!old) fail(404, 'NOT_FOUND', 'The old device is not registered for this staff member');
  const request: MockDeviceChange = {
    id: uid('dcr'),
    hospitalId,
    userId: body.userId,
    oldDeviceId: body.oldDeviceId,
    newDeviceId: body.newDeviceId.trim(),
    newDeviceLabel: body.newDeviceLabel.trim(),
    reason: body.reason.trim(),
    status: 'PENDING',
    createdAt: ctx.now().toISOString(),
  };
  ctx.db.deviceChangeRequests.push(request);
  audit(ctx, 'CREATE', 'DeviceChangeRequest', request.id, undefined, { hospitalId });
  return presentRequest(ctx.db, request);
}

/** Approval retires the old device and registers the new one for the user. */
function reviewChange(ctx: MockCtx, requestId: string, body: ReviewDeviceChangeRequest): DeviceChangeRequestDto {
  const request = ctx.db.deviceChangeRequests.find((r) => r.id === requestId);
  if (!request) fail(404, 'NOT_FOUND', 'Request not found');
  if (body?.decision !== 'APPROVE' && body?.decision !== 'REJECT') invalid({ decision: 'Choose approve or reject' });
  if (request.status !== 'PENDING') invalid({ requestId: 'This request was already reviewed' });

  if (body.decision === 'APPROVE') {
    if (isBlockedAnywhere(ctx.db, request.newDeviceId)) fail(403, 'DEVICE_BLOCKED', 'The new device is blocked');
    // Only this user moves off the old device; it is retired once nobody is left on it.
    const old = ctx.db.devices.find((d) => d.hospitalId === request.hospitalId && d.id === request.oldDeviceId);
    if (old) {
      old.userIds = old.userIds.filter((u) => u !== request.userId);
      if (old.userIds.length === 0) old.status = 'RETIRED';
    }
    endSessions(ctx.db, request.oldDeviceId, request.userId);
    const now = ctx.now().toISOString();
    const fresh = ctx.db.devices.find((d) => d.hospitalId === request.hospitalId && d.id === request.newDeviceId);
    if (!fresh) {
      ctx.db.devices.push({
        id: request.newDeviceId,
        hospitalId: request.hospitalId,
        label: request.newDeviceLabel,
        status: 'ACTIVE',
        registeredAt: now,
        userIds: [request.userId],
      });
    } else {
      fresh.status = 'ACTIVE';
      if (!fresh.userIds.includes(request.userId)) fresh.userIds.push(request.userId);
    }
  }
  request.status = body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  if (body.note?.trim()) request.reviewNote = body.note.trim();
  audit(ctx, 'UPDATE', 'DeviceChangeRequest', request.id, undefined, { hospitalId: request.hospitalId });
  return presentRequest(ctx.db, request);
}

export const deviceHandlers = {
  'devices.list': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    hospitalOrThrow(ctx.db, req.params.hospitalId);
    return listDevices(ctx, req.params.hospitalId, req.query as DeviceQuery | undefined);
  }),
  'devices.listAll': defineHandler((ctx, req) => listDevices(ctx, undefined, req.query as DeviceQuery | undefined)),
  'devices.register': defineHandler((ctx, req) => register(ctx, req.params.hospitalId, req.body as RegisterDeviceRequest)),
  'devices.block': defineHandler((ctx, req) => block(ctx, req.params.deviceId)),
  'devices.unblock': defineHandler((ctx, req) => unblock(ctx, req.params.deviceId)),
  'devices.setUsers': defineHandler((ctx, req) => setUsers(ctx, req.params.hospitalId, req.params.deviceId, req.body as SetDeviceUsersRequest)),
  'devices.requestChange': defineHandler((ctx, req) => requestChange(ctx, req.params.hospitalId, req.body as CreateDeviceChangeRequest)),
  'devices.listChangeRequests': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    hospitalOrThrow(ctx.db, req.params.hospitalId);
    return listRequests(ctx, req.params.hospitalId, req.query as DeviceChangeQuery | undefined);
  }),
  'devices.listAllChangeRequests': defineHandler((ctx, req) => listRequests(ctx, undefined, req.query as DeviceChangeQuery | undefined)),
  'devices.reviewChange': defineHandler((ctx, req) => reviewChange(ctx, req.params.requestId, req.body as ReviewDeviceChangeRequest)),
};
