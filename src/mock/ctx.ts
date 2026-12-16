// Per-request context of the mock backend, the handler wrapper and the guards every handler uses.
import { ApiError } from '../api/errors';
import type { ApiRequest } from '../api/transport';
import type { Position, SessionDto, StaffMembershipDto } from '../dto';
import { CommitThenThrow, membershipActive, mockNow, withDb } from './db';
import type { MockDb, MockUser } from './db';
import type { Handler } from './router';

export interface MockCtx {
  /** Working copy of the database; saved when the handler returns, dropped when it throws. */
  db: MockDb;
  /** Session of the bearer token, or null. */
  session: SessionDto | null;
  /** The mock clock (honours `globalThis.__karunNow`). */
  now: () => Date;
  /** Device id of the calling browser. */
  deviceId: string;
  /** The logged-in user record (internal; never put it in a response). */
  user: MockUser | null;
}

/** Public part of a user record. */
export function toUserDto(user: MockUser): SessionDto['user'] {
  const dto: SessionDto['user'] = { id: user.id, name: user.name, kind: user.kind };
  if (user.phone) dto.phone = user.phone;
  if (user.email) dto.email = user.email;
  if (user.globalPositions.length > 0) dto.globalPositions = [...user.globalPositions];
  return dto;
}

export function membershipsOf(db: MockDb, userId: string): StaffMembershipDto[] {
  return db.memberships
    .filter((m) => m.userId === userId && membershipActive(m))
    .map(({ userId: _u, active: _a, ...m }) => ({ ...m, positions: [...m.positions], deskIds: [...m.deskIds], headOfDepartmentIds: [...m.headOfDepartmentIds] }));
}

export function buildSession(db: MockDb, user: MockUser, token: string, activeHospitalId?: string): SessionDto {
  const session: SessionDto = { token, user: toUserDto(user), memberships: membershipsOf(db, user.id) };
  if (activeHospitalId) session.activeHospitalId = activeHospitalId;
  return session;
}

/** A device may be used by a user when it is ACTIVE for them and not BLOCKED at any hospital. */
export function deviceUsable(db: MockDb, userId: string, deviceId: string): boolean {
  const records = db.devices.filter((d) => d.id === deviceId);
  if (records.some((d) => d.status === 'BLOCKED')) return false;
  return records.some((d) => d.status === 'ACTIVE' && d.userIds.includes(userId));
}

/** A staff user needs one active membership (the platform admin has none and needs none). */
export function hasWorkplace(db: MockDb, user: MockUser): boolean {
  return user.globalPositions.includes('PLATFORM_ADMIN') || db.memberships.some((m) => m.userId === user.id && membershipActive(m));
}

function makeCtx(db: MockDb, req: ApiRequest): MockCtx {
  const row = req.token ? db.sessions.find((s) => s.token === req.token) : undefined;
  let user = row ? db.users.find((u) => u.id === row.userId && u.active) ?? null : null;
  // Staff sessions are bound to the device they logged in on and die with it.
  if (row && user && user.kind === 'STAFF' && !hasWorkplace(db, user)) user = null;
  if (row && user && user.kind === 'STAFF' && (row.deviceId !== req.deviceId || !deviceUsable(db, user.id, row.deviceId))) user = null;
  return {
    db,
    session: row && user ? buildSession(db, user, row.token, row.activeHospitalId) : null,
    now: mockNow,
    deviceId: req.deviceId,
    user,
  };
}

/** Throws an `ApiError`. */
export function fail(status: number, code: ApiError['code'], message: string, fieldErrors?: Record<string, string>): never {
  throw new ApiError(status, code, message, fieldErrors);
}

/** Validation failure (422) with per-field messages. */
export function invalid(fieldErrors: Record<string, string>, message = 'Validation failed'): never {
  return fail(422, 'VALIDATION', message, fieldErrors);
}

/** Keeps the writes made so far (e.g. an audit row) and fails the call. */
export function refuse(status: number, code: ApiError['code'], message: string): never {
  throw new CommitThenThrow(new ApiError(status, code, message));
}

/** The session, or 401. */
export function requireSession(ctx: MockCtx): SessionDto {
  if (!ctx.session) fail(401, 'UNAUTHENTICATED', 'Login required');
  return ctx.session;
}

/** Positions of the caller: global ones plus the hospital memberships (one hospital, or all of them). */
export function positionsOf(ctx: MockCtx, hospitalId?: string): Set<Position> {
  const out = new Set<Position>(ctx.session?.user.globalPositions ?? []);
  for (const m of ctx.session?.memberships ?? []) {
    if (hospitalId === undefined || m.hospitalId === hospitalId) for (const r of m.positions) out.add(r);
  }
  return out;
}

/** The caller must hold one of `positions` (in any hospital, or globally). 401 / 403. */
export function requirePosition(ctx: MockCtx, ...positions: Position[]): SessionDto {
  const session = requireSession(ctx);
  const have = positionsOf(ctx);
  if (!positions.some((r) => have.has(r))) fail(403, 'FORBIDDEN', 'Your position may not do this');
  return session;
}

/** The caller must hold one of `positions` in `hospitalId` (or globally). 401 / 403 / TENANT_FORBIDDEN. */
export function requirePositionIn(ctx: MockCtx, hospitalId: string, ...positions: Position[]): SessionDto {
  requireHospital(ctx, hospitalId);
  const have = positionsOf(ctx, hospitalId);
  if (!positions.some((r) => have.has(r))) fail(403, 'FORBIDDEN', 'Your position may not do this');
  return ctx.session as SessionDto;
}

/** Tenant scope (spec §3 rule 1): the caller must work in `hospitalId`, or be the platform admin. */
export function requireHospital(ctx: MockCtx, hospitalId: string): SessionDto {
  const session = requireSession(ctx);
  if (session.user.globalPositions?.includes('PLATFORM_ADMIN')) return session;
  if (!session.memberships.some((m) => m.hospitalId === hospitalId)) {
    fail(403, 'TENANT_FORBIDDEN', 'This belongs to another hospital');
  }
  return session;
}

function enforceEndpointPositions(ctx: MockCtx, req: ApiRequest): void {
  const allowed = req.endpoint.positions;
  if (allowed === 'PUBLIC') return;
  const session = requireSession(ctx);
  const global = session.user.globalPositions ?? [];
  if (global.some((r) => allowed.includes(r))) return;
  const hospitalId = req.params.hospitalId;
  const here = positionsOf(ctx, hospitalId);
  if (allowed.some((r) => here.has(r))) return;
  const isStaffUser = session.user.kind === 'STAFF' && !global.includes('PLATFORM_ADMIN');
  if (hospitalId !== undefined && isStaffUser && !session.memberships.some((m) => m.hospitalId === hospitalId)) {
    fail(403, 'TENANT_FORBIDDEN', 'This belongs to another hospital');
  }
  fail(403, 'FORBIDDEN', 'Your position may not do this');
}

type Sync<T> = T extends PromiseLike<unknown> ? never : T;

/**
 * Wraps a handler: re-reads the store, builds the `MockCtx`, enforces `endpoint.positions`, runs `fn` and saves.
 * If `fn` throws, nothing is saved (use `refuse` to keep the writes and fail).
 */
export function defineHandler<T>(fn: (ctx: MockCtx, req: ApiRequest) => Sync<T>): Handler {
  return (req) =>
    withDb((db) => {
      const ctx = makeCtx(db, req);
      enforceEndpointPositions(ctx, req);
      const result = fn(ctx, req);
      if (result instanceof Promise) throw new Error('Mock handlers must be synchronous (R10)');
      return result;
    });
}
