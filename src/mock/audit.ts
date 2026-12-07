import type { AuditLogDto } from '../dto';
import { uid } from './db';
import type { MockCtx } from './ctx';

/** Who and where, when the session cannot tell (refused logins). */
export interface AuditExtra {
  userId?: string;
  hospitalId?: string;
  deviceId?: string;
}

/** Appends an audit row (spec §3 rule 10). Part of the request's transaction: saved with it. */
export function audit(
  ctx: MockCtx,
  action: string,
  entity: string,
  entityId: string,
  patientId?: string,
  extra: AuditExtra = {},
): AuditLogDto {
  const row: AuditLogDto = {
    id: uid('aud'),
    at: ctx.now().toISOString(),
    userId: extra.userId ?? ctx.session?.user.id ?? '',
    action,
    entity,
    entityId,
  };
  const hospitalId = extra.hospitalId ?? ctx.session?.activeHospitalId;
  if (hospitalId) row.hospitalId = hospitalId;
  if (patientId) row.patientId = patientId;
  const deviceId = extra.deviceId ?? ctx.deviceId;
  if (deviceId) row.deviceId = deviceId;
  ctx.db.auditLogs.push(row);
  return row;
}
