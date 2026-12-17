// Mock handlers: audit logs, notification outbox, hospital reports, the department overview and "Reset demo data".
import type {
  AppointmentDto,
  AppointmentStatus,
  AuditLogDto,
  AuditQuery,
  DepartmentDoctorStatsDto,
  DepartmentOverviewDto,
  NotificationQuery,
  OkDto,
  PageResponse,
  PaymentMethod,
  PlatformAuditQuery,
  ReportCountDto,
  ReportDto,
  ReportQuery,
  StatusCountsDto,
} from '../../dto';
import { addDaysNpt, nptDate, nptToday } from '../../lib/time';
import { audit } from '../audit';
import { defineHandler, fail, invalid, requirePositionIn } from '../ctx';
import type { MockCtx } from '../ctx';
import type { MockDb } from '../db';
import { getDeviceId } from '../db';
import { paginate } from '../paging';
import { buildSeed } from '../seed';

const METHODS: PaymentMethod[] = ['ESEWA', 'KHALTI', 'FONEPAY', 'CASH'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type LogFilter = Omit<PlatformAuditQuery, 'page' | 'size'>;

/** Adds the user and patient names to one page of log rows (only the page, so large logs stay cheap). */
function withNames(db: MockDb, page: PageResponse<AuditLogDto>): PageResponse<AuditLogDto> {
  const name = (id: string | undefined) => (id ? db.users.find((u) => u.id === id)?.name : undefined);
  return {
    ...page,
    items: page.items.map((r) => {
      const row = { ...r };
      const user = name(r.userId);
      const patient = r.patientId ? db.patients.find((p) => p.id === r.patientId)?.name : undefined;
      if (user) row.userName = user;
      if (patient) row.patientName = patient;
      return row;
    }),
  };
}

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

const emptyCounts = (): StatusCountsDto => ({ total: 0, booked: 0, checkedIn: 0, inConsultation: 0, completed: 0, cancelled: 0, noShow: 0 });
const COUNT_KEY: Record<AppointmentStatus, keyof Omit<StatusCountsDto, 'total'>> = {
  BOOKED: 'booked', CHECKED_IN: 'checkedIn', IN_CONSULTATION: 'inConsultation', COMPLETED: 'completed', CANCELLED: 'cancelled', NO_SHOW: 'noShow',
};
function count(into: StatusCountsDto, a: AppointmentDto): void {
  into.total += 1;
  into[COUNT_KEY[a.status]] += 1;
}

/** Department head (or client admin) overview of one department for a period of at most 92 days. */
function departmentOverview(ctx: MockCtx, departmentId: string, q: ReportQuery): DepartmentOverviewDto {
  const dept = ctx.db.departments.find((d) => d.id === departmentId);
  if (!dept) fail(404, 'NOT_FOUND', 'Department not found');
  requirePositionIn(ctx, dept.hospitalId, 'CLIENT_ADMIN', 'DEPT_HEAD');
  const m = ctx.session?.memberships.find((x) => x.hospitalId === dept.hospitalId);
  if (!m?.positions.includes('CLIENT_ADMIN') && !m?.headOfDepartmentIds.includes(departmentId)) fail(403, 'FORBIDDEN', 'You are not the head of this department');
  if (!DATE.test(q?.from ?? '') || !DATE.test(q?.to ?? '')) invalid({ from: 'Enter the first and last date' });
  if (q.from > q.to) invalid({ to: 'The last date must not be before the first date' });
  const days: string[] = [];
  for (let d = q.from; d <= q.to && days.length <= 92; d = addDaysNpt(d, 1)) days.push(d);
  if (days.length > 92) invalid({ to: 'Choose at most 92 days' });

  const { db } = ctx;
  const nowIso = ctx.now().toISOString();
  const today = nptToday(ctx.now());
  const all = db.appointments.filter((a) => a.departmentId === departmentId);
  const inPeriod = all.filter((a) => nptDate(a.start) >= q.from && nptDate(a.start) <= q.to);
  const out: DepartmentOverviewDto = {
    departmentId, from: q.from, to: q.to, today: emptyCounts(), period: emptyCounts(),
    byDay: days.map((date) => ({ date, counts: emptyCounts() })), byDoctor: [], revenuePaisa: 0, noShowRate: 0,
  };
  const dayIndex = new Map(days.map((d, i) => [d, i]));
  const doctors = new Map<string, DepartmentDoctorStatsDto>();
  for (const as of db.assignments.filter((x) => x.departmentId === departmentId)) {
    const p = db.doctorProfiles.find((x) => x.id === as.doctorProfileId);
    if (p) doctors.set(p.id, { doctorProfileId: p.id, name: p.name, counts: emptyCounts(), today: emptyCounts(), revenuePaisa: 0 });
  }
  const doc = (a: AppointmentDto) => {
    if (!doctors.has(a.doctorProfileId)) doctors.set(a.doctorProfileId, { doctorProfileId: a.doctorProfileId, name: a.doctorName ?? a.doctorProfileId, counts: emptyCounts(), today: emptyCounts(), revenuePaisa: 0 });
    return doctors.get(a.doctorProfileId)!;
  };
  for (const a of all) {
    if (nptDate(a.start) === today) {
      count(out.today, a);
      count(doc(a).today, a);
    }
  }
  const netPaid = (invoiceId: string) => {
    const pays = db.payments.filter((p) => p.invoiceId === invoiceId && p.status === 'SUCCESS');
    const ids = new Set(pays.map((p) => p.id));
    return pays.reduce((s, p) => s + p.amountPaisa, 0) - db.refunds.filter((r) => ids.has(r.paymentId)).reduce((s, r) => s + r.amountPaisa, 0);
  };
  let due = 0;
  let noShows = 0;
  for (const a of inPeriod) {
    count(out.period, a);
    count(out.byDay[dayIndex.get(nptDate(a.start))!].counts, a);
    const d = doc(a);
    count(d.counts, a);
    // Consultation share of the invoice: the consultation line, scaled by what was actually kept after refunds.
    const inv = db.invoices.find((i) => i.id === a.invoiceId);
    if (inv && inv.totalPaisa > 0) {
      const consult = inv.lines.filter((l) => l.kind === 'CONSULTATION').reduce((s, l) => s + l.amountPaisa, 0);
      const kept = Math.round((consult * Math.max(0, netPaid(inv.id))) / inv.totalPaisa);
      out.revenuePaisa += kept;
      d.revenuePaisa += kept;
    }
    if (a.status !== 'CANCELLED' && a.start <= nowIso) {
      due += 1;
      if (a.status === 'NO_SHOW') noShows += 1;
    }
  }
  out.noShowRate = due === 0 ? 0 : noShows / due;
  out.byDoctor = [...doctors.values()].sort((x, y) => y.counts.total - x.counts.total || x.name.localeCompare(y.name));
  return out;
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
    return withNames(ctx.db, paginate(filterLogs(ctx.db.auditLogs.filter((r) => r.hospitalId === hospitalId), q), q));
  }),
  'admin.platformAuditLog': defineHandler((ctx, req) => {
    const q = req.query as PlatformAuditQuery | undefined;
    return withNames(ctx.db, paginate(filterLogs(ctx.db.auditLogs, q), q));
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
  'admin.departmentOverview': defineHandler((ctx, req) => departmentOverview(ctx, req.params.departmentId, req.query as unknown as ReportQuery)),
  'admin.report': defineHandler((ctx, req) => report(ctx, req.params.hospitalId, req.query as unknown as ReportQuery)),
  'admin.resetDemo': defineHandler((ctx) => resetDemo(ctx)),
};
