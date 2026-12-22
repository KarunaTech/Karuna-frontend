// Mock handlers: doctor search, availability, slot holds, booking, cancel/reschedule, desk and queue work.
// All times are UTC instants; day boundaries are Nepal dates (spec: R2, `ctx.now()` is the only clock).
import type {
  AppointmentDto,
  AppointmentQuery,
  HospitalAppointmentsQuery,
  AppointmentStatus,
  AvailabilityDto,
  AvailabilityQuery,
  BookableAssignmentDto,
  BookingResultDto,
  CancelPreviewDto,
  CancelRequest,
  CancelResultDto,
  ConfirmBookingRequest,
  CreateHoldRequest,
  DeskAppointmentsQuery,
  DoctorAssignmentDto,
  DoctorProfileDto,
  DoctorSearchQuery,
  DoctorSearchResultDto,
  HospitalDto,
  InvoiceDto,
  MyAppointmentsQuery,
  OkDto,
  PaymentDto,
  QueueStateDto,
  RefundDto,
  RescheduleRequest,
  SetStatusRequest,
  SlotDto,
  SlotHoldDto,
  SlotState,
} from '../../dto';
import { formatNpr } from '../../lib/money';
import { instantFromNpt, nptDate, nptTime, nptToday } from '../../lib/time';
import { approvedAt } from '../approval';
import { audit } from '../audit';
import { defineHandler, fail, invalid, refuse, requireHospital, requirePositionIn, positionsOf } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import type { MockDb, MockHold } from '../db';
import { queueBoth } from '../notify';
import { paginate } from '../paging';
import { sessionsOn } from '../schedule';
import { applyRefund, refundable } from './billing';
import { visibleDepartmentIds } from './hospital';

/** Today plus the next 13 Nepal days. */
const HORIZON_DAYS = 14;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAYMENT_METHODS = ['ESEWA', 'KHALTI', 'FONEPAY', 'CASH'];
const SOURCES = ['ONLINE', 'WALK_IN', 'PHONE'];
const ACTIVE_STATUSES: AppointmentStatus[] = ['BOOKED', 'CHECKED_IN', 'IN_CONSULTATION'];

// ---- time helpers ----

function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const ms = (instant: string) => new Date(instant).getTime();
const overlaps = (aStart: string, aEnd: string, bStart: string, bEnd: string) => ms(aStart) < ms(bEnd) && ms(bStart) < ms(aEnd);
const isLive = (hold: MockHold, now: Date) => ms(hold.expiresAt) > now.getTime();

// ---- lookups and bookability ----

interface Bookable {
  assignment: DoctorAssignmentDto;
  profile: DoctorProfileDto;
  hospital: HospitalDto;
}

/** Controller ruling 1: doctor APPROVED at the assignment's hospital, active assignment and active hospital; anything else is NOT_FOUND. */
function bookableOf(db: MockDb, assignment: DoctorAssignmentDto): Bookable | undefined {
  const profile = db.doctorProfiles.find((p) => p.id === assignment.doctorProfileId);
  const hospital = db.hospitals.find((h) => h.id === assignment.hospitalId);
  if (!profile || !approvedAt(db, profile.id, assignment.hospitalId) || !assignment.active || !hospital?.active) return undefined;
  return { assignment, profile, hospital };
}

function bookableOrThrow(db: MockDb, assignmentId: string | undefined): Bookable {
  const assignment = db.assignments.find((a) => a.id === assignmentId);
  const found = assignment ? bookableOf(db, assignment) : undefined;
  if (!found) fail(404, 'NOT_FOUND', 'Doctor is not available for booking');
  return found;
}

function appointmentOrThrow(db: MockDb, id: string): AppointmentDto {
  const appt = db.appointments.find((a) => a.id === id);
  if (!appt) fail(404, 'NOT_FOUND', 'Appointment not found');
  return appt;
}

function isPatient(ctx: MockCtx): boolean {
  return ctx.user?.kind === 'PATIENT';
}

function membershipIn(ctx: MockCtx, hospitalId: string) {
  return ctx.session?.memberships.find((m) => m.hospitalId === hospitalId);
}

// ---- access rules (R8: the hospital comes from the entity) ----

/** The caller is a receptionist whose desks serve `departmentId`. */
function requireDesk(ctx: MockCtx, hospitalId: string, departmentId: string): void {
  requirePositionIn(ctx, hospitalId, 'RECEPTIONIST');
  if (!visibleDepartmentIds(ctx.db, ctx.user?.id ?? '', hospitalId).includes(departmentId)) {
    fail(403, 'FORBIDDEN', 'None of your desks serves this department');
  }
}

/** The patient themselves, or a desk serving the department. */
function requirePatientOrDesk(ctx: MockCtx, appt: AppointmentDto): void {
  if (isPatient(ctx)) {
    if (appt.patientId !== ctx.user?.id) fail(403, 'FORBIDDEN', 'This is not your appointment');
    return;
  }
  requireDesk(ctx, appt.hospitalId, appt.departmentId);
}

/** Is the caller the doctor of this profile at this hospital? */
function isOwnDoctor(ctx: MockCtx, hospitalId: string, doctorProfileId: string): boolean {
  const m = membershipIn(ctx, hospitalId);
  return !!m && m.positions.includes('DOCTOR') && m.doctorProfileId === doctorProfileId;
}

function requireAppointmentRead(ctx: MockCtx, appt: AppointmentDto): void {
  if (isPatient(ctx)) {
    if (appt.patientId !== ctx.user?.id) fail(403, 'FORBIDDEN', 'This is not your appointment');
    return;
  }
  requireHospital(ctx, appt.hospitalId);
  const positions = positionsOf(ctx, appt.hospitalId);
  const m = membershipIn(ctx, appt.hospitalId);
  const ok =
    positions.has('CLIENT_ADMIN') ||
    (positions.has('DEPT_HEAD') && !!m?.headOfDepartmentIds.includes(appt.departmentId)) ||
    (positions.has('RECEPTIONIST') && visibleDepartmentIds(ctx.db, ctx.user?.id ?? '', appt.hospitalId).includes(appt.departmentId)) ||
    isOwnDoctor(ctx, appt.hospitalId, appt.doctorProfileId);
  if (!ok) fail(403, 'FORBIDDEN', 'Your position may not see this appointment');
}

/** Hold owner: the patient who made it, or a desk serving its department. */
function requireHoldAccess(ctx: MockCtx, hold: MockHold): void {
  if (isPatient(ctx)) {
    if (hold.createdBy !== ctx.user?.id) fail(403, 'FORBIDDEN', 'This hold belongs to someone else');
    return;
  }
  const assignment = ctx.db.assignments.find((a) => a.id === hold.assignmentId);
  requireDesk(ctx, hold.hospitalId, assignment?.departmentId ?? '');
}

// ---- slots ----

interface RawSlot {
  start: string;
  end: string;
  tokenNo?: number;
}

/** Every slot (or token) the weekly schedule gives on a Nepal date, leave days excluded. */
function rawSlots(db: MockDb, a: DoctorAssignmentDto, date: string): RawSlot[] {
  const out: RawSlot[] = [];
  for (const s of sessionsOn(a, date, db.leaves)) {
    const start = instantFromNpt(date, s.start);
    const end = instantFromNpt(date, s.end);
    if (a.mode === 'TOKEN') {
      for (let n = 1; n <= (s.tokenLimit ?? 0); n += 1) out.push({ start, end, tokenNo: n });
    } else {
      const len = Math.max(1, s.slotMinutes ?? 15) * 60000;
      for (let t = ms(start); t + len <= ms(end); t += len) out.push({ start: new Date(t).toISOString(), end: new Date(t + len).toISOString() });
    }
  }
  return out;
}

const sameSlot = (x: { start: string; tokenNo?: number }, raw: RawSlot) => x.start === raw.start && (raw.tokenNo === undefined || x.tokenNo === raw.tokenNo);

function activeAppointments(db: MockDb, assignmentId: string): AppointmentDto[] {
  return db.appointments.filter((x) => x.assignmentId === assignmentId && x.status !== 'CANCELLED');
}

function liveHolds(db: MockDb, assignmentId: string, now: Date): MockHold[] {
  return db.holds.filter((h) => h.assignmentId === assignmentId && isLive(h, now));
}

/** Controller ruling 4: the same doctor profile busy at another assignment (any hospital) in an overlapping range. */
function busyElsewhere(db: MockDb, a: DoctorAssignmentDto, start: string, end: string, now: Date, exceptApptId?: string): boolean {
  const others = new Set(db.assignments.filter((x) => x.doctorProfileId === a.doctorProfileId && x.id !== a.id).map((x) => x.id));
  if (others.size === 0) return false;
  const booked = db.appointments.some((x) => others.has(x.assignmentId) && x.id !== exceptApptId && x.status !== 'CANCELLED' && overlaps(x.start, x.end, start, end));
  return booked || db.holds.some((h) => others.has(h.assignmentId) && isLive(h, now) && overlaps(h.start, h.end, start, end));
}

function slotsOn(db: MockDb, a: DoctorAssignmentDto, date: string, now: Date): SlotDto[] {
  const raws = rawSlots(db, a, date);
  if (raws.length === 0) return [];
  const appts = activeAppointments(db, a.id);
  const holds = liveHolds(db, a.id, now);
  return raws.map((raw) => {
    let state: SlotState;
    if (ms(a.mode === 'TOKEN' ? raw.end : raw.start) <= now.getTime()) state = 'PAST';
    else if (appts.some((x) => sameSlot(x, raw)) || busyElsewhere(db, a, raw.start, raw.end, now)) state = 'BOOKED';
    else if (holds.some((h) => sameSlot(h, raw))) state = 'HELD';
    else state = 'FREE';
    const slot: SlotDto = { start: raw.start, end: raw.end, state };
    if (raw.tokenNo !== undefined) slot.tokenNo = raw.tokenNo;
    return slot;
  });
}

/** Earliest free start over today and the next 13 Nepal days. */
function nextFree(db: MockDb, a: DoctorAssignmentDto, now: Date): string | undefined {
  const today = nptToday(now);
  for (let i = 0; i < HORIZON_DAYS; i += 1) {
    const free = slotsOn(db, a, addDays(today, i), now)
      .filter((s) => s.state === 'FREE')
      .map((s) => s.start)
      .sort();
    if (free.length > 0) return free[0];
  }
  return undefined;
}

function checkWindow(now: Date, date: string | undefined, field: string): string {
  if (!date || !DATE.test(date)) invalid({ [field]: 'Enter a date as YYYY-MM-DD' });
  const today = nptToday(now);
  if (date < today || date > addDays(today, HORIZON_DAYS - 1)) invalid({ [field]: `Choose a date within the next ${HORIZON_DAYS} days` });
  return date;
}

// ---- directory and search ----

function bookableAssignments(db: MockDb, profileId: string): Bookable[] {
  return db.assignments
    .filter((a) => a.doctorProfileId === profileId)
    .map((a) => bookableOf(db, a))
    .filter((b): b is Bookable => !!b);
}

/** Each assignment carries its own next free time; the result carries the earliest of them. */
function withNext(db: MockDb, profile: DoctorProfileDto, list: Bookable[], now: Date): DoctorSearchResultDto {
  const assignments: BookableAssignmentDto[] = list.map((b) => {
    const next = nextFree(db, b.assignment, now);
    return next ? { ...b.assignment, nextAvailable: next } : { ...b.assignment };
  });
  const result: DoctorSearchResultDto = { profile, assignments };
  const firsts = assignments.map((a) => a.nextAvailable).filter((x): x is string => !!x).sort();
  if (firsts.length > 0) result.nextAvailable = firsts[0];
  return result;
}

function searchDoctors(ctx: MockCtx, query: DoctorSearchQuery | undefined): DoctorSearchResultDto[] {
  const now = ctx.now();
  const words = (query?.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const city = query?.city?.trim().toLowerCase();
  if (query?.date !== undefined && !DATE.test(query.date)) invalid({ date: 'Enter a date as YYYY-MM-DD' });
  const results: DoctorSearchResultDto[] = [];
  for (const profile of ctx.db.doctorProfiles) {
    const kept = bookableAssignments(ctx.db, profile.id).filter(({ assignment: a, hospital }) => {
      if (query?.hospitalId && a.hospitalId !== query.hospitalId) return false;
      if (query?.departmentId && a.departmentId !== query.departmentId) return false;
      if (city && hospital.address.city.toLowerCase() !== city) return false;
      if (query?.date && sessionsOn(a, query.date, ctx.db.leaves).length === 0) return false;
      const dept = ctx.db.departments.find((d) => d.id === a.departmentId)?.name ?? '';
      const hay = `${profile.name} ${profile.specialty ?? ''} ${dept} ${hospital.name}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    if (kept.length === 0) continue;
    const result = withNext(ctx.db, profile, kept, now);
    results.push(result);
  }
  // Tier is deliberately ignored: only the next free time (then the name) orders the list.
  return results.sort((x, y) => {
    if (x.nextAvailable && y.nextAvailable && x.nextAvailable !== y.nextAvailable) return x.nextAvailable.localeCompare(y.nextAvailable);
    if (!!x.nextAvailable !== !!y.nextAvailable) return x.nextAvailable ? -1 : 1;
    return x.profile.name.localeCompare(y.profile.name);
  });
}

function getDoctor(ctx: MockCtx, profileId: string): DoctorSearchResultDto {
  const profile = ctx.db.doctorProfiles.find((p) => p.id === profileId);
  const list = profile ? bookableAssignments(ctx.db, profileId) : [];
  if (!profile || list.length === 0) fail(404, 'NOT_FOUND', 'Doctor not found');
  return withNext(ctx.db, profile, list, ctx.now());
}

function availability(ctx: MockCtx, assignmentId: string, query: AvailabilityQuery | undefined): AvailabilityDto {
  const { assignment } = bookableOrThrow(ctx.db, assignmentId);
  const now = ctx.now();
  const date = checkWindow(now, query?.date, 'date');
  return { assignmentId, date, slots: slotsOn(ctx.db, assignment, date, now) };
}

// ---- holds ----

const toHoldDto = (h: MockHold): SlotHoldDto => {
  const dto: SlotHoldDto = { id: h.id, expiresAt: h.expiresAt, assignmentId: h.assignmentId, start: h.start, end: h.end };
  if (h.tokenNo !== undefined) dto.tokenNo = h.tokenNo;
  return dto;
};

function createHold(ctx: MockCtx, body: CreateHoldRequest): SlotHoldDto {
  const { assignment, hospital } = bookableOrThrow(ctx.db, body?.assignmentId);
  const now = ctx.now();
  const user = ctx.user;
  if (!user) fail(401, 'UNAUTHENTICATED', 'Login required');
  if (isPatient(ctx)) {
    if (body.patientId !== user.id) fail(403, 'FORBIDDEN', 'You can only book for yourself');
  } else {
    requireDesk(ctx, assignment.hospitalId, assignment.departmentId);
    if (!ctx.db.patients.some((p) => p.id === body.patientId)) fail(404, 'NOT_FOUND', 'Patient not found');
  }
  if (!body.start || Number.isNaN(ms(body.start))) invalid({ start: 'Choose a slot' });
  checkWindow(now, nptDate(body.start), 'start');
  const candidates = rawSlots(ctx.db, assignment, nptDate(body.start)).filter((r) => r.start === body.start);
  if (candidates.length === 0) invalid({ start: 'This is not a bookable time' });
  // SLOT: the start must be in the future. TOKEN: the session stays issuable until its end.
  if (ms(assignment.mode === 'TOKEN' ? candidates[0].end : body.start) <= now.getTime()) invalid({ start: 'This time has already passed' });

  const appts = activeAppointments(ctx.db, assignment.id);
  const holds = liveHolds(ctx.db, assignment.id, now);
  const raw = candidates.find((c) => !appts.some((x) => sameSlot(x, c)) && !holds.some((h) => sameSlot(h, c)));
  if (!raw) fail(409, 'SLOT_TAKEN', 'This slot is no longer free');
  if (busyElsewhere(ctx.db, assignment, raw.start, raw.end, now)) fail(409, 'DOCTOR_DOUBLE_BOOKED', 'The doctor is booked elsewhere at this time');

  const hold: MockHold = {
    id: uid('hold'),
    expiresAt: new Date(now.getTime() + hospital.settings.slotHoldMinutes * 60000).toISOString(),
    assignmentId: assignment.id,
    start: raw.start,
    end: raw.end,
    patientId: body.patientId,
    hospitalId: assignment.hospitalId,
    createdBy: user.id,
  };
  if (raw.tokenNo !== undefined) hold.tokenNo = raw.tokenNo;
  ctx.db.holds.push(hold);
  return toHoldDto(hold);
}

function releaseHold(ctx: MockCtx, holdId: string): OkDto {
  const hold = ctx.db.holds.find((h) => h.id === holdId);
  if (!hold) fail(404, 'NOT_FOUND', 'Hold not found');
  requireHoldAccess(ctx, hold);
  ctx.db.holds = ctx.db.holds.filter((h) => h.id !== holdId);
  return { ok: true };
}

/** The hold, checked for existence and access (lifetime is checked by `expireOrKeep`). */
function liveHoldOrThrow(ctx: MockCtx, holdId: string | undefined): MockHold {
  const hold = ctx.db.holds.find((h) => h.id === holdId);
  if (!hold) fail(404, 'NOT_FOUND', 'Hold not found');
  requireHoldAccess(ctx, hold);
  return hold;
}

/** An expired hold is removed (and the removal saved) before HOLD_EXPIRED is raised. */
function expireOrKeep(ctx: MockCtx, hold: MockHold): void {
  if (!isLive(hold, ctx.now())) {
    ctx.db.holds = ctx.db.holds.filter((h) => h.id !== hold.id);
    refuse(409, 'HOLD_EXPIRED', 'The hold has expired; choose the slot again');
  }
}

// ---- booking ----

function describeWhen(a: { start: string; tokenNo?: number }): string {
  return `${nptDate(a.start)} ${nptTime(a.start)}${a.tokenNo ? `, token ${a.tokenNo}` : ''}`;
}

function notifyVars(ctx: MockCtx, appt: AppointmentDto, extra: Record<string, string> = {}): Record<string, string> {
  return {
    ref: appt.ref,
    doctor: appt.doctorName ?? '',
    hospital: appt.hospitalName ?? '',
    when: describeWhen(appt),
    hospitalId: appt.hospitalId,
    appointmentId: appt.id,
    ...extra,
  };
}

function notifyPatient(ctx: MockCtx, appt: AppointmentDto, template: string, extra: Record<string, string> = {}): void {
  const phone = ctx.db.patients.find((p) => p.id === appt.patientId)?.phone;
  if (phone) queueBoth(ctx.db, phone, template, notifyVars(ctx, appt, extra));
}

function nextRef(db: MockDb, code: string, date: string): string {
  const prefix = `${code}-${date.replace(/-/g, '')}-`;
  const n = db.appointments.filter((a) => a.ref.startsWith(prefix)).length + 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

function confirm(ctx: MockCtx, body: ConfirmBookingRequest): BookingResultDto {
  const hold = liveHoldOrThrow(ctx, body?.holdId);
  if (!PAYMENT_METHODS.includes(body.payment?.method)) invalid({ payment: 'Choose a payment method' });
  const method = body.payment.method;
  if (method === 'CASH' && isPatient(ctx)) fail(403, 'FORBIDDEN', 'Cash is taken at the hospital desk');
  if (body.source !== undefined && !SOURCES.includes(body.source)) invalid({ source: 'Unknown booking source' });
  expireOrKeep(ctx, hold);

  const { assignment, profile, hospital } = bookableOrThrow(ctx.db, hold.assignmentId);
  const patient = ctx.db.patients.find((p) => p.id === hold.patientId);
  if (!patient) fail(404, 'NOT_FOUND', 'Patient not found');
  const department = ctx.db.departments.find((d) => d.id === assignment.departmentId);
  const now = ctx.now().toISOString();
  const apptId = uid('appt');
  const invoiceId = uid('inv');

  const appt: AppointmentDto = {
    id: apptId,
    ref: nextRef(ctx.db, hospital.code, nptDate(hold.start)),
    hospitalId: hospital.id,
    departmentId: assignment.departmentId,
    doctorProfileId: profile.id,
    assignmentId: assignment.id,
    patientId: patient.id,
    start: hold.start,
    end: hold.end,
    status: 'BOOKED',
    source: isPatient(ctx) ? 'ONLINE' : body.source ?? 'WALK_IN',
    invoiceId,
    patientName: patient.name,
    doctorName: profile.name,
    departmentName: department?.name ?? '',
    hospitalName: hospital.name,
  };
  if (hold.tokenNo !== undefined) appt.tokenNo = hold.tokenNo;

  const fee = assignment.feePaisa;
  const paid = method !== 'CASH';
  const invoice: InvoiceDto = {
    id: invoiceId,
    hospitalId: hospital.id,
    patientId: patient.id,
    lines: [{ kind: 'CONSULTATION', refId: apptId, description: `Consultation, ${profile.name}`, qty: 1, unitPaisa: fee, amountPaisa: fee }],
    totalPaisa: fee,
    paidPaisa: paid ? fee : 0,
    status: paid ? 'PAID' : 'UNPAID',
    createdAt: now,
    appointmentId: apptId,
  };
  const result: BookingResultDto = { appointment: appt, invoice };
  if (paid) {
    const payment: PaymentDto = {
      id: uid('pay'),
      invoiceId,
      method,
      amountPaisa: fee,
      status: 'SUCCESS',
      providerRef: `${method.slice(0, 3)}${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
      at: now,
    };
    ctx.db.payments.push(payment);
    result.payment = payment;
    audit(ctx, 'CREATE', 'Payment', payment.id, patient.id, { hospitalId: hospital.id });
  }
  ctx.db.holds = ctx.db.holds.filter((h) => h.id !== hold.id);
  ctx.db.appointments.push(appt);
  ctx.db.invoices.push(invoice);
  audit(ctx, 'CREATE', 'Appointment', apptId, patient.id, { hospitalId: hospital.id });
  notifyPatient(ctx, appt, 'BOOKING_CONFIRMED');
  return result;
}

function reschedule(ctx: MockCtx, appointmentId: string, body: RescheduleRequest): AppointmentDto {
  const appt = appointmentOrThrow(ctx.db, appointmentId);
  requirePatientOrDesk(ctx, appt);
  if (appt.status !== 'BOOKED') invalid({ appointmentId: 'Only a booked appointment can be moved' });
  const hold = liveHoldOrThrow(ctx, body?.holdId);
  const target = ctx.db.assignments.find((a) => a.id === hold.assignmentId);
  if (hold.patientId !== appt.patientId) invalid({ holdId: 'This hold is for another patient' });
  if (!target || target.id !== appt.assignmentId) {
    invalid({ holdId: 'The new slot must be with the same doctor and department, so the invoice stays correct' });
  }
  expireOrKeep(ctx, hold);
  const { assignment, profile } = bookableOrThrow(ctx.db, hold.assignmentId);
  appt.assignmentId = assignment.id;
  appt.doctorProfileId = profile.id;
  appt.doctorName = profile.name;
  appt.start = hold.start;
  appt.end = hold.end;
  if (hold.tokenNo !== undefined) appt.tokenNo = hold.tokenNo;
  else delete appt.tokenNo;
  ctx.db.holds = ctx.db.holds.filter((h) => h.id !== hold.id);
  audit(ctx, 'UPDATE', 'Appointment', appt.id, appt.patientId, { hospitalId: appt.hospitalId });
  notifyPatient(ctx, appt, 'BOOKING_RESCHEDULED');
  return appt;
}

function previewOf(ctx: MockCtx, appt: AppointmentDto): CancelPreviewDto {
  const hospital = ctx.db.hospitals.find((h) => h.id === appt.hospitalId);
  const { cancelBeforeHours, refundPercent } = hospital?.settings ?? { cancelBeforeHours: 0, refundPercent: 0 };
  const invoice = ctx.db.invoices.find((i) => i.id === appt.invoiceId);
  const hoursBefore = (ms(appt.start) - ctx.now().getTime()) / 3600000;
  const eligible = hoursBefore >= cancelBeforeHours;
  // Only the consultation fee is refundable; medicine lines added later are not.
  const consultation = invoice ? invoice.lines.filter((l) => l.kind === 'CONSULTATION').reduce((sum, l) => sum + l.amountPaisa, 0) : 0;
  const refundPaisa = eligible && invoice ? Math.floor((Math.min(invoice.paidPaisa, consultation) * refundPercent) / 100) : 0;
  return { appointmentId: appt.id, refundable: eligible && refundPaisa > 0, refundPaisa, refundPercent, cancelBeforeHours };
}

function cancelPreview(ctx: MockCtx, appointmentId: string): CancelPreviewDto {
  const appt = appointmentOrThrow(ctx.db, appointmentId);
  requirePatientOrDesk(ctx, appt);
  return previewOf(ctx, appt);
}

function cancel(ctx: MockCtx, appointmentId: string, body: CancelRequest | undefined): CancelResultDto {
  const appt = appointmentOrThrow(ctx.db, appointmentId);
  requirePatientOrDesk(ctx, appt);
  if (appt.status !== 'BOOKED') invalid({ appointmentId: 'Only a booked appointment can be cancelled' });
  if (ms(appt.start) <= ctx.now().getTime()) invalid({ appointmentId: 'This appointment has already started' });
  const preview = previewOf(ctx, appt);
  const reason = body?.reason?.trim() || 'Appointment cancelled';
  const invoice = ctx.db.invoices.find((i) => i.id === appt.invoiceId);

  let refund: RefundDto | undefined;
  if (invoice && preview.refundPaisa > 0) {
    // Refund from the payments of this invoice, largest remainder first (normally just one payment).
    let left = preview.refundPaisa;
    const rows: RefundDto[] = [];
    const payments = ctx.db.payments.filter((p) => p.invoiceId === invoice.id && p.status === 'SUCCESS').sort((a, b) => refundable(ctx.db, b) - refundable(ctx.db, a));
    for (const payment of payments) {
      const part = Math.min(left, refundable(ctx.db, payment));
      if (part <= 0) continue;
      rows.push(applyRefund(ctx, invoice, payment, part, reason));
      left -= part;
    }
    if (rows.length > 0) refund = { ...rows[0], amountPaisa: rows.reduce((s, r) => s + r.amountPaisa, 0) };
  }
  appt.status = 'CANCELLED';
  if (invoice && invoice.paidPaisa === 0 && invoice.status === 'UNPAID') {
    invoice.status = 'VOID';
    audit(ctx, 'UPDATE', 'Invoice', invoice.id, appt.patientId, { hospitalId: appt.hospitalId });
  }
  audit(ctx, 'CANCEL', 'Appointment', appt.id, appt.patientId, { hospitalId: appt.hospitalId });
  notifyPatient(ctx, appt, 'BOOKING_CANCELLED', { refund: refund ? formatNpr(refund.amountPaisa) : 'none' });
  const result: CancelResultDto = { appointment: appt };
  if (refund) result.refund = refund;
  return result;
}

// ---- desk, doctor and queue ----

function checkIn(ctx: MockCtx, appt: AppointmentDto): AppointmentDto {
  if (appt.status !== 'BOOKED') invalid({ appointmentId: 'Only a booked appointment can be checked in' });
  appt.status = 'CHECKED_IN';
  appt.checkedInAt = ctx.now().toISOString();
  audit(ctx, 'CHECK_IN', 'Appointment', appt.id, appt.patientId, { hospitalId: appt.hospitalId });
  return appt;
}

/** Allowed moves of the status; cancelling goes through `booking.cancel`. */
const DESK_MOVES: Partial<Record<AppointmentStatus, AppointmentStatus[]>> = { BOOKED: ['CHECKED_IN', 'NO_SHOW'], CHECKED_IN: ['NO_SHOW'] };
const DOCTOR_MOVES: Partial<Record<AppointmentStatus, AppointmentStatus[]>> = {
  BOOKED: ['NO_SHOW'],
  CHECKED_IN: ['IN_CONSULTATION', 'NO_SHOW'],
  IN_CONSULTATION: ['COMPLETED'],
};

function setStatus(ctx: MockCtx, appointmentId: string, body: SetStatusRequest): AppointmentDto {
  const appt = appointmentOrThrow(ctx.db, appointmentId);
  requireHospital(ctx, appt.hospitalId);
  const doctor = isOwnDoctor(ctx, appt.hospitalId, appt.doctorProfileId);
  const desk = positionsOf(ctx, appt.hospitalId).has('RECEPTIONIST') && visibleDepartmentIds(ctx.db, ctx.user?.id ?? '', appt.hospitalId).includes(appt.departmentId);
  if (!doctor && !desk) fail(403, 'FORBIDDEN', 'Your position may not change this appointment');
  const allowed = [...(doctor ? DOCTOR_MOVES[appt.status] ?? [] : []), ...(desk ? DESK_MOVES[appt.status] ?? [] : [])];
  if (!allowed.includes(body?.status)) invalid({ status: `Cannot move from ${appt.status} to ${String(body?.status)}` });
  if (body.status === 'CHECKED_IN') return checkIn(ctx, appt);
  appt.status = body.status;
  audit(ctx, 'UPDATE', 'Appointment', appt.id, appt.patientId, { hospitalId: appt.hospitalId });
  return appt;
}

/** The caller is a desk serving the assignment's department or the assignment's own doctor. */
function requireQueueStaff(ctx: MockCtx, assignmentId: string): DoctorAssignmentDto {
  const assignment = ctx.db.assignments.find((a) => a.id === assignmentId);
  if (!assignment) fail(404, 'NOT_FOUND', 'Assignment not found');
  requireHospital(ctx, assignment.hospitalId);
  if (isOwnDoctor(ctx, assignment.hospitalId, assignment.doctorProfileId)) return assignment;
  requireDesk(ctx, assignment.hospitalId, assignment.departmentId);
  return assignment;
}

function queueState(ctx: MockCtx, assignment: DoctorAssignmentDto): QueueStateDto {
  const date = nptToday(ctx.now());
  const today = ctx.db.appointments.filter((a) => a.assignmentId === assignment.id && nptDate(a.start) === date);
  const waiting = today
    .filter((a) => a.status === 'CHECKED_IN')
    .sort((a, b) => (a.tokenNo ?? 0) - (b.tokenNo ?? 0) || a.start.localeCompare(b.start));
  const serving = today.filter((a) => a.status === 'IN_CONSULTATION').sort((a, b) => (b.calledAt ?? '').localeCompare(a.calledAt ?? ''));
  const state: QueueStateDto = { assignmentId: assignment.id, date, waiting };
  if (serving[0]) state.nowServing = serving[0];
  return state;
}

function callNext(ctx: MockCtx, assignmentId: string): QueueStateDto {
  const assignment = requireQueueStaff(ctx, assignmentId);
  const next = queueState(ctx, assignment).waiting[0];
  if (next) {
    next.status = 'IN_CONSULTATION';
    next.calledAt = ctx.now().toISOString();
    audit(ctx, 'UPDATE', 'Appointment', next.id, next.patientId, { hospitalId: next.hospitalId });
  }
  return queueState(ctx, assignment);
}

// ---- lists ----

const byStart = (a: AppointmentDto, b: AppointmentDto) => a.start.localeCompare(b.start) || (a.tokenNo ?? 0) - (b.tokenNo ?? 0);

function inRange(a: AppointmentDto, query: AppointmentQuery | undefined): boolean {
  const d = nptDate(a.start);
  return (!query?.from || d >= query.from) && (!query?.to || d <= query.to) && (!query?.status || a.status === query.status);
}

function myAppointments(ctx: MockCtx, query: MyAppointmentsQuery | undefined) {
  const now = ctx.now().getTime();
  const mine = ctx.db.appointments.filter((a) => a.patientId === ctx.user?.id);
  const upcoming = (a: AppointmentDto) => ACTIVE_STATUSES.includes(a.status) && ms(a.end) > now;
  if (query?.when === 'PAST') return paginate(mine.filter((a) => !upcoming(a)).sort((a, b) => byStart(b, a)), query);
  return paginate(mine.filter(upcoming).sort(byStart), query);
}

function deskAppointments(ctx: MockCtx, hospitalId: string, query: DeskAppointmentsQuery | undefined) {
  requirePositionIn(ctx, hospitalId, 'RECEPTIONIST');
  if (!query?.date || !DATE.test(query.date)) invalid({ date: 'Enter a date as YYYY-MM-DD' });
  let depts = visibleDepartmentIds(ctx.db, ctx.user?.id ?? '', hospitalId);
  if (query.deskId) {
    const desk = ctx.db.desks.find((d) => d.id === query.deskId && d.hospitalId === hospitalId);
    if (!desk || !membershipIn(ctx, hospitalId)?.deskIds.includes(desk.id)) fail(403, 'FORBIDDEN', 'You do not work at this desk');
    depts = depts.filter((d) => desk.departmentIds.includes(d));
  }
  const rows = ctx.db.appointments
    .filter((a) => a.hospitalId === hospitalId && depts.includes(a.departmentId) && nptDate(a.start) === query.date && (!query.status || a.status === query.status))
    .sort(byStart);
  return paginate(rows, query);
}

/** Every appointment of a hospital, newest first (client admin and platform admin). */
function hospitalAppointments(ctx: MockCtx, hospitalId: string, query: HospitalAppointmentsQuery | undefined) {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'CLIENT_ADMIN');
  const rows = ctx.db.appointments
    .filter((a) => a.hospitalId === hospitalId && inRange(a, query))
    .filter((a) => (!query?.departmentId || a.departmentId === query.departmentId) && (!query?.doctorProfileId || a.doctorProfileId === query.doctorProfileId) && (!query?.patientId || a.patientId === query.patientId))
    .sort((a, b) => byStart(b, a));
  return paginate(rows, query);
}

function departmentAppointments(ctx: MockCtx, departmentId: string, query: AppointmentQuery | undefined) {
  const dept = ctx.db.departments.find((d) => d.id === departmentId);
  if (!dept) fail(404, 'NOT_FOUND', 'Department not found');
  requirePositionIn(ctx, dept.hospitalId, 'CLIENT_ADMIN', 'DEPT_HEAD');
  const isAdmin = positionsOf(ctx, dept.hospitalId).has('CLIENT_ADMIN');
  if (!isAdmin && !membershipIn(ctx, dept.hospitalId)?.headOfDepartmentIds.includes(departmentId)) fail(403, 'FORBIDDEN', 'You are not the head of this department');
  return paginate(ctx.db.appointments.filter((a) => a.departmentId === departmentId && inRange(a, query)).sort(byStart), query);
}

function doctorAppointments(ctx: MockCtx, profileId: string, query: AppointmentQuery | undefined) {
  if (!ctx.db.doctorProfiles.some((p) => p.id === profileId)) fail(404, 'NOT_FOUND', 'Doctor profile not found');
  const memberships = ctx.session?.memberships ?? [];
  const mayRead = (a: AppointmentDto) =>
    memberships.some(
      (m) => m.hospitalId === a.hospitalId && ((m.positions.includes('DOCTOR') && m.doctorProfileId === profileId) || (m.positions.includes('DEPT_HEAD') && m.headOfDepartmentIds.includes(a.departmentId))),
    );
  const doctorHere = memberships.some((m) => m.positions.includes('DOCTOR') && m.doctorProfileId === profileId);
  const headsHere = ctx.db.assignments.some((a) => a.doctorProfileId === profileId && memberships.some((m) => m.hospitalId === a.hospitalId && m.headOfDepartmentIds.includes(a.departmentId)));
  if (!doctorHere && !headsHere) fail(403, 'FORBIDDEN', 'You may not see this doctor\'s appointments');
  const rows = ctx.db.appointments
    .filter((a) => a.doctorProfileId === profileId && mayRead(a) && (!query?.hospitalId || a.hospitalId === query.hospitalId) && inRange(a, query))
    .sort(byStart);
  return paginate(rows, query);
}

export const bookingHandlers = {
  'booking.listHospitals': defineHandler((ctx) => ctx.db.hospitals.filter((h) => h.active)),
  'booking.getHospital': defineHandler((ctx, req) => {
    const h = ctx.db.hospitals.find((x) => x.id === req.params.hospitalId && x.active);
    if (!h) fail(404, 'NOT_FOUND', 'Hospital not found');
    return h;
  }),
  'booking.listDepartments': defineHandler((ctx, req) => {
    if (!ctx.db.hospitals.some((x) => x.id === req.params.hospitalId && x.active)) fail(404, 'NOT_FOUND', 'Hospital not found');
    return ctx.db.departments.filter((d) => d.hospitalId === req.params.hospitalId);
  }),
  'booking.searchDoctors': defineHandler((ctx, req) => searchDoctors(ctx, req.query as DoctorSearchQuery | undefined)),
  'booking.getDoctor': defineHandler((ctx, req) => getDoctor(ctx, req.params.doctorProfileId)),
  'booking.availability': defineHandler((ctx, req) => availability(ctx, req.params.assignmentId, req.query as AvailabilityQuery | undefined)),
  'booking.createHold': defineHandler((ctx, req) => createHold(ctx, req.body as CreateHoldRequest)),
  'booking.releaseHold': defineHandler((ctx, req) => releaseHold(ctx, req.params.holdId)),
  'booking.confirm': defineHandler((ctx, req) => confirm(ctx, req.body as ConfirmBookingRequest)),
  'booking.getAppointment': defineHandler((ctx, req) => {
    const appt = appointmentOrThrow(ctx.db, req.params.appointmentId);
    requireAppointmentRead(ctx, appt);
    return appt;
  }),
  'booking.reschedule': defineHandler((ctx, req) => reschedule(ctx, req.params.appointmentId, req.body as RescheduleRequest)),
  'booking.cancelPreview': defineHandler((ctx, req) => cancelPreview(ctx, req.params.appointmentId)),
  'booking.cancel': defineHandler((ctx, req) => cancel(ctx, req.params.appointmentId, req.body as CancelRequest | undefined)),
  'booking.checkIn': defineHandler((ctx, req) => {
    const appt = appointmentOrThrow(ctx.db, req.params.appointmentId);
    requireDesk(ctx, appt.hospitalId, appt.departmentId);
    return checkIn(ctx, appt);
  }),
  'booking.setStatus': defineHandler((ctx, req) => setStatus(ctx, req.params.appointmentId, req.body as SetStatusRequest)),
  'booking.myAppointments': defineHandler((ctx, req) => myAppointments(ctx, req.query as MyAppointmentsQuery | undefined)),
  'booking.deskAppointments': defineHandler((ctx, req) => deskAppointments(ctx, req.params.hospitalId, req.query as DeskAppointmentsQuery | undefined)),
  'booking.hospitalAppointments': defineHandler((ctx, req) => hospitalAppointments(ctx, req.params.hospitalId, req.query as HospitalAppointmentsQuery | undefined)),
  'booking.departmentAppointments': defineHandler((ctx, req) => departmentAppointments(ctx, req.params.departmentId, req.query as AppointmentQuery | undefined)),
  'booking.doctorAppointments': defineHandler((ctx, req) => doctorAppointments(ctx, req.params.doctorProfileId, req.query as AppointmentQuery | undefined)),
  'booking.queue': defineHandler((ctx, req) => queueState(ctx, requireQueueStaff(ctx, req.params.assignmentId))),
  'booking.callNext': defineHandler((ctx, req) => callNext(ctx, req.params.assignmentId)),
};
