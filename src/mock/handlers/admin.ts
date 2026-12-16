// Mock handlers: audit logs, notification outbox, hospital reports and "Reset demo data".
import type { AuditLogDto, AuditQuery, NotificationQuery, OkDto, PaymentMethod, PlatformAuditQuery, ReportCountDto, ReportDto, ReportQuery } from '../../dto';
import { nptDate } from '../../lib/time';
import { audit } from '../audit';
import { defineHandler, invalid, requirePositionIn } from '../ctx';
import type { MockCtx } from '../ctx';
import { getDeviceId } from '../db';
import { paginate } from '../paging';
import { buildSeed } from '../seed';

const METHODS: PaymentMethod[] = ['ESEWA', 'KHALTI', 'FONEPAY', 'CASH'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type LogFilter = Omit<PlatformAuditQuery, 'page' | 'size'>;

function filterLogs(rows: AuditLogDto[], q: LogFilter | undefined): AuditLogDto[] {
  return rows
    .filter((r) => !q?.hospitalId || r.hospitalId === q.hospitalId)
    .filter((r) => !q?.userId || r.userId === q.userId)
    .filter((r) => !q?.patientId || r.patientId === q.patientId)
    .filter((r) => !q?.action || r.action === q.action)
    .filter((r) => !q?.from || r.at >= q.from)
    .filter((r) => !q?.to || r.at < q.to)
    .reverse()
    .sort((a, b) => b.at.localeCompare(a.at));
}

function report(ctx: MockCtx, hospitalId: string, q: ReportQuery): ReportDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN', 'PLATFORM_ADMIN');
  if (!DATE.test(q?.from ?? '') || !DATE.test(q?.to ?? '')) invalid({ from: 'Enter the first and last date' });
  if (q.from > q.to) invalid({ to: 'The last date must not be before the first date' });
  const inRange = (instant: string) => {
    const d = nptDate(instant);
    return d >= q.from && d <= q.to;
  };
  const { db } = ctx;
  const nowIso = ctx.now().toISOString();

  const appts = db.appointments.filter((a) => a.hospitalId === hospitalId && a.status !== 'CANCELLED' && inRange(a.start));
  const tally = (keyOf: (a: (typeof appts)[number]) => string, labelOf: (key: string) => string): ReportCountDto[] => {
    const counts = new Map<string, number>();
    for (const a of appts) counts.set(keyOf(a), (counts.get(keyOf(a)) ?? 0) + 1);
    return [...counts].map(([key, count]) => ({ key, label: labelOf(key), count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  };
  const appointmentsByDepartment = tally((a) => a.departmentId, (k) => db.departments.find((d) => d.id === k)?.name ?? k);
  const appointmentsByDoctor = tally((a) => a.doctorProfileId, (k) => db.doctorProfiles.find((d) => d.id === k)?.name ?? k);

  const invoiceIds = new Set(db.invoices.filter((i) => i.hospitalId === hospitalId).map((i) => i.id));
  const revenue = Object.fromEntries(METHODS.map((m) => [m, 0])) as Record<PaymentMethod, number>;
  const methodOf = new Map<string, PaymentMethod>();
  for (const p of db.payments) {
    if (!invoiceIds.has(p.invoiceId) || p.status !== 'SUCCESS') continue;
    methodOf.set(p.id, p.method);
    if (inRange(p.at)) revenue[p.method] += p.amountPaisa;
  }
  for (const r of db.refunds) {
    const method = methodOf.get(r.paymentId);
    if (method && inRange(r.at)) revenue[method] -= r.amountPaisa;
  }

  const due = appts.filter((a) => a.start <= nowIso);
  const noShows = due.filter((a) => a.status === 'NO_SHOW').length;
  return { appointmentsByDepartment, appointmentsByDoctor, revenueByMethodPaisa: revenue, noShowRate: due.length === 0 ? 0 : noShows / due.length };
}

/** Replaces the whole database with a fresh seed (this browser's device is registered again). The caller's session survives when its user exists in the seed. */
function resetDemo(ctx: MockCtx): OkDto {
  const token = ctx.session?.token;
  const keep = ctx.db.sessions.find((s) => s.token === token);
  const fresh = buildSeed(ctx.now(), getDeviceId());
  if (keep && fresh.users.some((u) => u.id === keep.userId)) fresh.sessions.push(keep);
  Object.assign(ctx.db, fresh);
  audit(ctx, 'RESET', 'Demo', 'demo');
  return { ok: true };
}

export const adminHandlers = {
  'admin.auditLog': defineHandler((ctx, req) => {
    const hospitalId = req.params.hospitalId;
    requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN', 'PLATFORM_ADMIN');
    const q = req.query as AuditQuery | undefined;
    return paginate(filterLogs(ctx.db.auditLogs.filter((r) => r.hospitalId === hospitalId), q), q);
  }),
  'admin.platformAuditLog': defineHandler((ctx, req) => {
    const q = req.query as PlatformAuditQuery | undefined;
    return paginate(filterLogs(ctx.db.auditLogs, q), q);
  }),
  'admin.notifications': defineHandler((ctx, req) => {
    const q = req.query as NotificationQuery | undefined;
    const rows = ctx.db.notifications
      .filter((n) => !q?.channel || n.channel === q.channel)
      .filter((n) => !q?.status || n.status === q.status)
      .reverse()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return paginate(rows, q);
  }),
  'admin.report': defineHandler((ctx, req) => report(ctx, req.params.hospitalId, req.query as unknown as ReportQuery)),
  'admin.resetDemo': defineHandler((ctx) => resetDemo(ctx)),
};
