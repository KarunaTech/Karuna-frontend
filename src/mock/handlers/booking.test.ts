import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, setAuthToken } from '../../api/client';
import { instantFromNpt } from '../../lib/time';
import { loadDb, saveDb } from '../db';
import type { MockDb } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';

/** Sunday 2026-12-06 05:45 NPT; Monday 2026-12-07 is "tomorrow". */
const T0 = '2026-12-06T00:00:00.000Z';
const MON = '2026-12-07';
const SUN = '2026-12-06';

const setNow = (iso: string) => {
  globalThis.__karunNow = () => new Date(iso);
};

beforeEach(() => {
  setupMock();
  setNow(T0);
});
afterEach(() => {
  globalThis.__karunNow = undefined;
});

function edit(fn: (db: MockDb) => void): void {
  const db = loadDb();
  fn(db);
  saveDb(db);
}

async function asPatient(phone: string) {
  const s = await api.auth.patientVerifyOtp({ phone, otp: '123456' });
  setAuthToken(s.token);
  return s.user.id;
}

const PT1 = '9841100001';
const PT2 = '9851100002';
const PT3 = '9861100003';
const slotAt = (hhmm: string, date = MON) => instantFromNpt(date, hhmm);

/** The patient holds and pays (wallet) a slot of an assignment. */
async function book(assignmentId: string, hhmm: string, phone = PT1, date = MON) {
  const patientId = await asPatient(phone);
  const hold = await api.booking.createHold({ assignmentId, start: slotAt(hhmm, date), patientId });
  return api.booking.confirm({ holdId: hold.id, payment: { method: 'ESEWA' } });
}

describe('holds', () => {
  it('a second hold on the same slot is SLOT_TAKEN; an expired hold cannot be confirmed and frees the slot', async () => {
    const p1 = await asPatient(PT1);
    const hold = await api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:00'), patientId: p1 });
    expect(hold.expiresAt).toBe('2026-12-06T00:05:00.000Z');

    const p2 = await asPatient(PT2);
    const err = await errorOf(() => api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:00'), patientId: p2 }));
    expect(err).toMatchObject({ status: 409, code: 'SLOT_TAKEN' });
    const held = await api.booking.availability({ assignmentId: 'as-adhikari-1' }, { date: MON });
    expect(held.slots.find((s) => s.start === slotAt('10:00'))!.state).toBe('HELD');

    setNow('2026-12-06T00:05:00.000Z');
    await asPatient(PT1);
    expect((await errorOf(() => api.booking.confirm({ holdId: hold.id, payment: { method: 'ESEWA' } }))).code).toBe('HOLD_EXPIRED');
    const free = await api.booking.availability({ assignmentId: 'as-adhikari-1' }, { date: MON });
    expect(free.slots.find((s) => s.start === slotAt('10:00'))!.state).toBe('FREE');
    expect(loadDb().holds.find((h) => h.id === hold.id)).toBeUndefined();
    await asPatient(PT2);
    expect((await api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:00'), patientId: p2 })).id).toBeTruthy();
  });

  it('confirming a hold long after it lapsed still says HOLD_EXPIRED', async () => {
    const p1 = await asPatient(PT1);
    const hold = await api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:00'), patientId: p1 });
    setNow('2026-12-06T02:00:00.000Z'); // two hours later
    await asPatient(PT2);
    await api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('11:00'), patientId: 'pt-2' }); // other traffic
    await asPatient(PT1);
    expect((await errorOf(() => api.booking.confirm({ holdId: hold.id, payment: { method: 'ESEWA' } }))).code).toBe('HOLD_EXPIRED');
    expect((await errorOf(() => api.booking.confirm({ holdId: hold.id, payment: { method: 'ESEWA' } }))).code).toBe('NOT_FOUND');
  });

  it('release frees the slot; patients hold only for themselves; past and off-grid starts are refused', async () => {
    const p1 = await asPatient(PT1);
    const hold = await api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:00'), patientId: p1 });
    await api.booking.releaseHold({ holdId: hold.id });
    expect(loadDb().holds).toHaveLength(0);
    expect((await errorOf(() => api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:00'), patientId: 'pt-2' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:05'), patientId: p1 }))).code).toBe('VALIDATION');
    setNow('2026-12-07T04:30:00.000Z'); // 10:15 NPT Monday
    const past = await errorOf(() => api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:00'), patientId: p1 }));
    expect(past.code).toBe('VALIDATION');
    const day = await api.booking.availability({ assignmentId: 'as-adhikari-1' }, { date: MON });
    expect(day.slots.find((s) => s.start === slotAt('10:00'))!.state).toBe('PAST');
  });

  it('uses the hospital hold minutes', async () => {
    edit((db) => {
      db.hospitals.find((h) => h.id === 'hos-ktm')!.settings.slotHoldMinutes = 2;
    });
    const p1 = await asPatient(PT1);
    const hold = await api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:00'), patientId: p1 });
    expect(hold.expiresAt).toBe('2026-12-06T00:02:00.000Z');
  });
});

describe('double booking across hospitals', () => {
  it('a booking at A blocks the overlapping slot at B (hold refused, availability BOOKED)', async () => {
    edit((db) => {
      const b = db.assignments.find((a) => a.id === 'as-adhikari-2')!;
      b.schedule = { days: [{ weekday: 'MONDAY', sessions: [{ start: '09:00', end: '13:00', slotMinutes: 15 }] }] };
    });
    await book('as-adhikari-1', '10:00');
    const p2 = await asPatient(PT2);
    const err = await errorOf(() => api.booking.createHold({ assignmentId: 'as-adhikari-2', start: slotAt('10:00'), patientId: p2 }));
    expect(err).toMatchObject({ status: 409, code: 'DOCTOR_DOUBLE_BOOKED' });
    const day = await api.booking.availability({ assignmentId: 'as-adhikari-2' }, { date: MON });
    expect(day.slots.find((s) => s.start === slotAt('10:00'))!.state).toBe('BOOKED');
    expect(day.slots.find((s) => s.start === slotAt('10:15'))!.state).toBe('FREE');
    // a live hold elsewhere blocks too
    await api.booking.createHold({ assignmentId: 'as-adhikari-2', start: slotAt('11:00'), patientId: p2 });
    expect((await errorOf(() => api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('11:00'), patientId: p2 }))).code).toBe('DOCTOR_DOUBLE_BOOKED');
  });
});

describe('doctor at two hospitals', () => {
  it('each assignment reports its own next free time', async () => {
    edit((db) => {
      // Adhikari works Mondays at LTP only from 11:00; KTM is fully booked by removing its sessions.
      db.assignments.find((a) => a.id === 'as-adhikari-1')!.schedule = { days: [] };
      db.assignments.find((a) => a.id === 'as-adhikari-2')!.schedule = { days: [{ weekday: 'TUESDAY', sessions: [{ start: '11:00', end: '12:00', slotMinutes: 20 }] }] };
    });
    const [r] = await api.booking.searchDoctors({ q: 'adhikari' });
    const ktm = r.assignments.find((a) => a.id === 'as-adhikari-1')!;
    const ltp = r.assignments.find((a) => a.id === 'as-adhikari-2')!;
    expect(ktm.nextAvailable).toBeUndefined();
    expect(ltp.nextAvailable).toBe(slotAt('11:00', '2026-12-08'));
    expect(r.nextAvailable).toBe(ltp.nextAvailable);
    const one = await api.booking.getDoctor({ doctorProfileId: 'dp-adhikari' });
    expect(one.assignments.find((a) => a.id === 'as-adhikari-1')!.nextAvailable).toBeUndefined();
    expect(one.assignments.find((a) => a.id === 'as-adhikari-2')!.nextAvailable).toBe(ltp.nextAvailable);
  });
});

describe('TOKEN mode', () => {
  it('gives tokens 1..limit in order and refuses a full session', async () => {
    edit((db) => {
      db.assignments.find((a) => a.id === 'as-karki-1')!.schedule.days.forEach((d) => d.sessions.forEach((s) => (s.tokenLimit = 2)));
    });
    const start = slotAt('09:00', SUN);
    const hold = async (phone: string) => {
      const patientId = await asPatient(phone);
      return api.booking.createHold({ assignmentId: 'as-karki-1', start, patientId });
    };
    const h1 = await hold(PT1);
    const h2 = await hold(PT2);
    expect([h1.tokenNo, h2.tokenNo]).toEqual([1, 2]);
    expect((await errorOf(() => hold(PT3))).code).toBe('SLOT_TAKEN');
    const day = await api.booking.availability({ assignmentId: 'as-karki-1' }, { date: SUN });
    expect(day.slots.map((s) => [s.tokenNo, s.state])).toEqual([[1, 'HELD'], [2, 'HELD']]);
    await asPatient(PT1);
    const res = await api.booking.confirm({ holdId: h1.id, payment: { method: 'KHALTI' } });
    expect(res.appointment.tokenNo).toBe(1);
    const after = await api.booking.availability({ assignmentId: 'as-karki-1' }, { date: SUN });
    expect(after.slots[0].state).toBe('BOOKED');
  });
});

describe('TOKEN session lifetime', () => {
  it('issues a token mid-session and refuses once the session has ended', async () => {
    const start = slotAt('09:00', SUN);
    setNow('2026-12-06T04:30:00.000Z'); // 10:15 NPT, session 09:00-12:00 running
    const p1 = await asPatient(PT1);
    const day = await api.booking.availability({ assignmentId: 'as-karki-1' }, { date: SUN });
    expect(day.slots[0].state).toBe('FREE');
    const hold = await api.booking.createHold({ assignmentId: 'as-karki-1', start, patientId: p1 });
    expect(hold.tokenNo).toBe(1);
    setNow('2026-12-06T06:15:00.000Z'); // 12:00 NPT, session over
    const over = await api.booking.availability({ assignmentId: 'as-karki-1' }, { date: SUN });
    expect(over.slots.every((s) => s.state === 'PAST')).toBe(true);
    expect((await errorOf(() => api.booking.createHold({ assignmentId: 'as-karki-1', start, patientId: p1 }))).code).toBe('VALIDATION');
  });
});

describe('search and bookability', () => {
  it('pending, suspended and inactive-hospital doctors are not searchable and cannot be held', async () => {
    edit((db) => {
      db.assignments.find((a) => a.id === 'as-khadka-1')!.active = true;
      for (const a of db.doctorApprovals.filter((x) => x.doctorProfileId === 'dp-bhattarai')) a.status = 'SUSPENDED';
      db.hospitals.find((h) => h.id === 'hos-pkr')!.active = false;
    });
    const ids = (await api.booking.searchDoctors()).map((r) => r.profile.id);
    expect(ids).not.toContain('dp-khadka');
    expect(ids).not.toContain('dp-bhattarai');
    expect(ids).not.toContain('dp-thapa');
    expect(ids).toContain('dp-shrestha');
    const p1 = await asPatient(PT1);
    for (const id of ['as-khadka-1', 'as-bhattarai-1', 'as-thapa-1']) {
      expect((await errorOf(() => api.booking.createHold({ assignmentId: id, start: slotAt('11:00'), patientId: p1 }))).code).toBe('NOT_FOUND');
      expect((await errorOf(() => api.booking.availability({ assignmentId: id }, { date: MON }))).code).toBe('NOT_FOUND');
    }
    expect((await errorOf(() => api.booking.getDoctor({ doctorProfileId: 'dp-khadka' }))).code).toBe('NOT_FOUND');
  });

  it('filters by text, city, department and date and sorts by next free slot', async () => {
    const all = await api.booking.searchDoctors();
    expect(all.length).toBe(12);
    const nexts = all.map((r) => r.nextAvailable);
    expect(nexts.every((n) => n !== undefined)).toBe(true);
    expect([...nexts].sort()).toEqual(nexts);

    const pkr = await api.booking.searchDoctors({ city: 'Pokhara' });
    expect(pkr.map((r) => r.profile.id).sort()).toEqual(['dp-basnet', 'dp-rai', 'dp-thapa']);
    expect(await api.booking.searchDoctors({ q: 'cardio' })).toHaveLength(2);
    const adhikari = await api.booking.searchDoctors({ q: 'adhikari', hospitalId: 'hos-ltp' });
    expect(adhikari).toHaveLength(1);
    expect(adhikari[0].assignments.map((a) => a.id)).toEqual(['as-adhikari-2']);
    const dept = await api.booking.searchDoctors({ departmentId: 'dep-ktm-ortho' });
    expect(dept.map((r) => r.profile.id)).toEqual(['dp-bhattarai']);
    // Sunday: Shrestha (Mon/Wed/Fri) does not work, Karki does
    const sunday = (await api.booking.searchDoctors({ date: SUN })).map((r) => r.profile.id);
    expect(sunday).toContain('dp-karki');
    expect(sunday).not.toContain('dp-shrestha');
  });

  it('skips leave days when finding the next free slot', async () => {
    edit((db) => {
      db.leaves.push({ id: 'lv1', doctorProfileId: 'dp-bhattarai', hospitalId: 'hos-ktm', date: MON, reason: 'Conference' });
    });
    const [r] = await api.booking.searchDoctors({ departmentId: 'dep-ktm-ortho' });
    expect(r.nextAvailable).toBe(slotAt('11:00', '2026-12-09'));
    expect((await api.booking.availability({ assignmentId: 'as-bhattarai-1' }, { date: MON })).slots).toEqual([]);
  });

  it('availability covers today and the next 13 Nepal days, around NPT midnight', async () => {
    setNow('2026-12-06T18:14:00.000Z'); // 23:59 NPT Sunday
    expect((await api.booking.availability({ assignmentId: 'as-karki-1' }, { date: SUN })).slots.every((s) => s.state === 'PAST')).toBe(true);
    expect((await errorOf(() => api.booking.availability({ assignmentId: 'as-karki-1' }, { date: '2026-12-20' }))).code).toBe('VALIDATION');
    setNow('2026-12-06T18:15:00.000Z'); // 00:00 NPT Monday
    expect((await errorOf(() => api.booking.availability({ assignmentId: 'as-karki-1' }, { date: SUN }))).code).toBe('VALIDATION');
    const day = await api.booking.availability({ assignmentId: 'as-adhikari-1' }, { date: MON });
    expect(day.slots[0].state).toBe('FREE');
    expect((await api.booking.availability({ assignmentId: 'as-karki-1' }, { date: '2026-12-20' })).slots.length).toBeGreaterThan(0);
    expect((await errorOf(() => api.booking.availability({ assignmentId: 'as-karki-1' }, { date: '2026-12-21' }))).code).toBe('VALIDATION');
  });
});

describe('confirm', () => {
  it('creates appointment, invoice, payment and queues one SMS and one WhatsApp row', async () => {
    const res = await book('as-shrestha-1', '10:00');
    expect(res.appointment).toMatchObject({ status: 'BOOKED', source: 'ONLINE', hospitalId: 'hos-ktm', doctorProfileId: 'dp-shrestha', patientId: 'pt-1', start: slotAt('10:00'), end: slotAt('10:20') });
    expect(res.appointment.ref).toMatch(/^KTM-20261207-\d{4}$/);
    expect(res.invoice).toMatchObject({ totalPaisa: 150000, paidPaisa: 150000, status: 'PAID', appointmentId: res.appointment.id });
    expect(res.invoice.lines).toHaveLength(1);
    expect(res.invoice.lines[0]).toMatchObject({ kind: 'CONSULTATION', refId: res.appointment.id, unitPaisa: 150000, amountPaisa: 150000 });
    expect(res.payment).toMatchObject({ method: 'ESEWA', amountPaisa: 150000, status: 'SUCCESS' });
    const rows = loadDb().notifications.filter((n) => n.template === 'BOOKING_CONFIRMED');
    expect(rows.map((n) => n.channel).sort()).toEqual(['SMS', 'WHATSAPP']);
    expect(rows.every((n) => n.status === 'QUEUED' && n.to === '9841100001' && n.appointmentId === res.appointment.id && n.hospitalId === 'hos-ktm')).toBe(true);
    expect(loadDb().auditLogs.some((a) => a.action === 'CREATE' && a.entity === 'Appointment' && a.entityId === res.appointment.id && a.patientId === 'pt-1')).toBe(true);
    expect(loadDb().holds).toHaveLength(0);
    const day = await api.booking.availability({ assignmentId: 'as-shrestha-1' }, { date: MON });
    expect(day.slots.find((s) => s.start === slotAt('10:00'))!.state).toBe('BOOKED');
  });

  it('CASH is staff only and leaves the invoice UNPAID', async () => {
    const p1 = await asPatient(PT1);
    const hold = await api.booking.createHold({ assignmentId: 'as-shrestha-1', start: slotAt('10:00'), patientId: p1 });
    expect((await errorOf(() => api.booking.confirm({ holdId: hold.id, payment: { method: 'CASH' } }))).code).toBe('FORBIDDEN');
    expect(loadDb().holds).toHaveLength(1);

    await loginAs('ktm.desk1');
    const hold2 = await api.booking.createHold({ assignmentId: 'as-shrestha-1', start: slotAt('10:20'), patientId: 'pt-2' });
    const res = await api.booking.confirm({ holdId: hold2.id, payment: { method: 'CASH' }, source: 'WALK_IN' });
    expect(res.payment).toBeUndefined();
    expect(res.invoice).toMatchObject({ status: 'UNPAID', paidPaisa: 0, totalPaisa: 150000 });
    expect(res.appointment.source).toBe('WALK_IN');
    const paid = await api.billing.recordPayment({ invoiceId: res.invoice.id }, { method: 'CASH', amountPaisa: 150000 });
    expect(paid.invoice).toMatchObject({ status: 'PAID', paidPaisa: 150000 });
    expect(paid.payments).toHaveLength(1);
  });

  it('a receptionist cannot hold for a department none of their desks serves', async () => {
    await loginAs('ktm.desk2'); // desk 2 serves gm, peds, ortho
    const err = await errorOf(() => api.booking.createHold({ assignmentId: 'as-shrestha-1', start: slotAt('10:00'), patientId: 'pt-1' }));
    expect(err.code).toBe('FORBIDDEN');
    await loginAs('ltp.desk1');
    expect((await errorOf(() => api.booking.createHold({ assignmentId: 'as-shrestha-1', start: slotAt('10:00'), patientId: 'pt-1' }))).code).toBe('TENANT_FORBIDDEN');
  });
});

describe('cancel and reschedule', () => {
  it('refunds 80% when cancelled 5 hours before, nothing 3 hours before', async () => {
    const a = await book('as-thapa-1', '09:00'); // fee 50000, Monday 09:00 NPT = 03:15Z
    const b = await book('as-thapa-1', '09:15');
    expect(a.invoice.paidPaisa).toBe(50000);

    setNow('2026-12-06T22:15:00.000Z'); // 5 h before 09:00
    await asPatient(PT1);
    const preview = await api.booking.cancelPreview({ appointmentId: a.appointment.id });
    expect(preview).toMatchObject({ refundable: true, refundPaisa: 40000, refundPercent: 80, cancelBeforeHours: 4 });
    const done = await api.booking.cancel({ appointmentId: a.appointment.id }, { reason: 'Travelling' });
    expect(done.appointment.status).toBe('CANCELLED');
    expect(done.refund).toMatchObject({ amountPaisa: 40000, reason: 'Travelling' });
    const detail = await api.billing.getInvoice({ invoiceId: a.invoice.id });
    expect(detail.invoice).toMatchObject({ status: 'PARTIALLY_REFUNDED', paidPaisa: 10000 });
    expect(detail.refunds).toHaveLength(1);
    expect(loadDb().notifications.filter((n) => n.template === 'BOOKING_CANCELLED').map((n) => n.channel).sort()).toEqual(['SMS', 'WHATSAPP']);
    const day = await api.booking.availability({ assignmentId: 'as-thapa-1' }, { date: MON });
    expect(day.slots.find((s) => s.start === slotAt('09:00'))!.state).toBe('FREE');

    setNow('2026-12-07T00:30:00.000Z'); // 3 h before 09:15 NPT (03:30Z)
    const none = await api.booking.cancel({ appointmentId: b.appointment.id }, {});
    expect(none.refund).toBeUndefined();
    expect((await api.billing.getInvoice({ invoiceId: b.invoice.id })).invoice).toMatchObject({ status: 'PAID', paidPaisa: 50000 });
    expect((await errorOf(() => api.booking.cancel({ appointmentId: b.appointment.id }, {}))).code).toBe('VALIDATION');
  });

  it('only the owner cancels or reads; another patient is FORBIDDEN', async () => {
    const a = await book('as-thapa-1', '09:00');
    await asPatient(PT2);
    expect((await errorOf(() => api.booking.cancel({ appointmentId: a.appointment.id }, {}))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.booking.getAppointment({ appointmentId: a.appointment.id }))).code).toBe('FORBIDDEN');
  });

  it('reschedule moves the appointment to the held slot, carries payment over and notifies', async () => {
    const a = await book('as-thapa-1', '09:00');
    const hold = await api.booking.createHold({ assignmentId: 'as-thapa-1', start: slotAt('11:00'), patientId: 'pt-1' });
    const moved = await api.booking.reschedule({ appointmentId: a.appointment.id }, { holdId: hold.id });
    expect(moved).toMatchObject({ id: a.appointment.id, start: slotAt('11:00'), status: 'BOOKED', invoiceId: a.invoice.id });
    expect(loadDb().holds).toHaveLength(0);
    expect(loadDb().notifications.filter((n) => n.template === 'BOOKING_RESCHEDULED')).toHaveLength(2);
    const day = await api.booking.availability({ assignmentId: 'as-thapa-1' }, { date: MON });
    expect(day.slots.find((s) => s.start === slotAt('09:00'))!.state).toBe('FREE');
    expect(day.slots.find((s) => s.start === slotAt('11:00'))!.state).toBe('BOOKED');
    // a hold in a different department is refused
    const other = await api.booking.createHold({ assignmentId: 'as-adhikari-1', start: slotAt('10:00'), patientId: 'pt-1' });
    expect((await errorOf(() => api.booking.reschedule({ appointmentId: a.appointment.id }, { holdId: other.id }))).code).toBe('VALIDATION');
  });
});

describe('cancel, void invoices and refunds', () => {
  /** A desk books a cardiology slot for pt-1 with the cash payment still to collect. */
  async function cashBooking(hhmm = '10:20') {
    await loginAs('ktm.desk1');
    const hold = await api.booking.createHold({ assignmentId: 'as-shrestha-1', start: slotAt(hhmm), patientId: 'pt-1' });
    return api.booking.confirm({ holdId: hold.id, payment: { method: 'CASH' }, source: 'WALK_IN' });
  }

  it('cancelling with nothing paid sets the invoice VOID, which cannot be paid or take lines', async () => {
    const res = await cashBooking();
    await api.booking.cancel({ appointmentId: res.appointment.id }, {});
    const detail = await api.billing.getInvoice({ invoiceId: res.invoice.id });
    expect(detail.invoice.status).toBe('VOID');
    expect((await errorOf(() => api.billing.recordPayment({ invoiceId: res.invoice.id }, { method: 'CASH', amountPaisa: 1000 }))).code).toBe('VALIDATION');
    const listed = await api.billing.listInvoices({ hospitalId: 'hos-ktm' }, { status: 'VOID' });
    expect(listed.items.map((i) => i.id)).toContain(res.invoice.id);
  });

  it('an over-the-counter sale after a cancelled cash booking gets a new invoice, not the void one', async () => {
    const res = await cashBooking();
    await api.booking.cancel({ appointmentId: res.appointment.id }, {});
    await loginAs('ktm.pharma');
    const med = (await api.pharmacy.listMedicines({ hospitalId: 'hos-ktm' })).find((m) => !m.prescriptionRequired)!;
    const sale = await api.pharmacy.dispenseOverCounter({ hospitalId: 'hos-ktm' }, { patientId: 'pt-1', lines: [{ medicineId: med.id, qty: 1 }] });
    expect(sale.invoice.id).not.toBe(res.invoice.id);
    expect(sale.invoice.appointmentId).toBeUndefined();
    expect(sale.invoice.status).toBe('UNPAID');
    expect((await api.billing.getInvoice({ invoiceId: res.invoice.id })).invoice).toMatchObject({ status: 'VOID', totalPaisa: 150000 });
    // a second counter sale joins the open invoice that has no appointment
    const again = await api.pharmacy.dispenseOverCounter({ hospitalId: 'hos-ktm' }, { patientId: 'pt-1', lines: [{ medicineId: med.id, qty: 1 }] });
    expect(again.invoice.id).toBe(sale.invoice.id);
  });

  it('an over-the-counter sale never joins an unpaid appointment invoice', async () => {
    const res = await cashBooking();
    await loginAs('ktm.pharma');
    const med = (await api.pharmacy.listMedicines({ hospitalId: 'hos-ktm' })).find((m) => !m.prescriptionRequired)!;
    const sale = await api.pharmacy.dispenseOverCounter({ hospitalId: 'hos-ktm' }, { patientId: 'pt-1', lines: [{ medicineId: med.id, qty: 1 }] });
    expect(sale.invoice.id).not.toBe(res.invoice.id);
  });

  it('the refund covers the consultation only, not medicines added to the appointment invoice', async () => {
    const a = await book('as-thapa-1', '09:00'); // fee 50000, paid by wallet
    edit((db) => {
      const inv = db.invoices.find((i) => i.id === a.invoice.id)!;
      inv.lines.push({ kind: 'MEDICINE', refId: 'med-x', description: 'Medicine', qty: 1, unitPaisa: 20000, amountPaisa: 20000 });
      inv.totalPaisa = 70000;
      inv.paidPaisa = 70000;
      db.payments.push({ id: 'pay-med', invoiceId: inv.id, method: 'CASH', amountPaisa: 20000, status: 'SUCCESS', at: T0 });
    });
    setNow('2026-12-06T22:15:00.000Z'); // 5 h before
    await asPatient(PT1);
    const preview = await api.booking.cancelPreview({ appointmentId: a.appointment.id });
    expect(preview.refundPaisa).toBe(40000); // 80% of 50000, not of 70000
    const done = await api.booking.cancel({ appointmentId: a.appointment.id }, {});
    expect(done.refund?.amountPaisa).toBe(40000);
    expect((await api.billing.getInvoice({ invoiceId: a.invoice.id })).invoice.paidPaisa).toBe(30000);
  });

  it('reschedule must stay within the same assignment', async () => {
    const a = await book('as-shrestha-1', '10:00');
    edit((db) => {
      const base = db.assignments.find((x) => x.id === 'as-shrestha-1')!;
      db.assignments.push({ ...base, id: 'as-shrestha-x' });
    });
    const hold = await api.booking.createHold({ assignmentId: 'as-shrestha-x', start: slotAt('11:00'), patientId: 'pt-1' });
    expect((await errorOf(() => api.booking.reschedule({ appointmentId: a.appointment.id }, { holdId: hold.id }))).code).toBe('VALIDATION');
  });
});

describe('desk work', () => {
  async function cardioAppointment() {
    const res = await book('as-shrestha-1', '10:00');
    return res.appointment.id;
  }

  it('check-in needs a desk serving the department', async () => {
    const id = await cardioAppointment();
    await loginAs('ktm.desk2');
    expect((await errorOf(() => api.booking.checkIn({ appointmentId: id }))).code).toBe('FORBIDDEN');
    await loginAs('ktm.desk1');
    const checked = await api.booking.checkIn({ appointmentId: id });
    expect(checked).toMatchObject({ status: 'CHECKED_IN', checkedInAt: T0 });
    expect(loadDb().auditLogs.some((a) => a.action === 'CHECK_IN' && a.entityId === id)).toBe(true);
    expect((await errorOf(() => api.booking.checkIn({ appointmentId: id }))).code).toBe('VALIDATION');
    await loginAs('ltp.desk1');
    expect((await errorOf(() => api.booking.checkIn({ appointmentId: id }))).code).toBe('TENANT_FORBIDDEN');
  });

  it('desk list shows only the visible departments; narrows by desk', async () => {
    await cardioAppointment();
    await book('as-bhattarai-1', '11:00', PT2);
    await loginAs('ktm.desk2');
    const mine = await api.booking.deskAppointments({ hospitalId: 'hos-ktm' }, { date: MON });
    expect(mine.items.map((a) => a.doctorProfileId)).toEqual(['dp-bhattarai']);
    await loginAs('ktm.desk1');
    const both = await api.booking.deskAppointments({ hospitalId: 'hos-ktm' }, { date: MON });
    expect(both.items.map((a) => a.doctorProfileId)).toEqual(['dp-shrestha', 'dp-bhattarai']);
    expect(both).toMatchObject({ total: 2, page: 0 });
    const desk1 = await api.booking.deskAppointments({ hospitalId: 'hos-ktm' }, { date: MON, deskId: 'desk-ktm-1' });
    expect(desk1.items.map((a) => a.doctorProfileId)).toEqual(['dp-shrestha']);
    expect((await errorOf(() => api.booking.deskAppointments({ hospitalId: 'hos-ktm' }, { date: MON, deskId: 'desk-ktm-9' }))).code).toBe('FORBIDDEN');
  });

  it('department head, doctor and patient lists; status changes and callNext', async () => {
    const id = await cardioAppointment();
    await loginAs('ktm.head.cardio');
    const dept = await api.booking.departmentAppointments({ departmentId: 'dep-ktm-cardio' }, { from: MON, to: MON });
    expect(dept.items.map((a) => a.id)).toEqual([id]);
    expect((await errorOf(() => api.booking.departmentAppointments({ departmentId: 'dep-ktm-gm' }))).code).toBe('FORBIDDEN');
    expect(dept.items[0]).toMatchObject({ patientName: 'Ramesh Koirala', doctorName: 'Dr. Rajesh Shrestha', departmentName: 'Cardiology' });

    await loginAs('ktm.desk1');
    await api.booking.checkIn({ appointmentId: id });
    setNow('2026-12-07T04:00:00.000Z'); // 09:45 NPT Monday
    await loginAs('dr.shrestha');
    const docList = await api.booking.doctorAppointments({ doctorProfileId: 'dp-shrestha' }, {});
    expect(docList.items.map((a) => a.id)).toContain(id);
    expect(docList.items.every((a) => a.doctorProfileId === 'dp-shrestha')).toBe(true);
    const q0 = await api.booking.queue({ assignmentId: 'as-shrestha-1' });
    expect(q0.waiting.map((a) => a.id)).toEqual([id]);
    const called = await api.booking.callNext({ assignmentId: 'as-shrestha-1' });
    expect(called.nowServing).toMatchObject({ id, status: 'IN_CONSULTATION' });
    expect(called.waiting).toEqual([]);
    expect((await api.booking.setStatus({ appointmentId: id }, { status: 'COMPLETED' })).status).toBe('COMPLETED');
    expect((await errorOf(() => api.booking.setStatus({ appointmentId: id }, { status: 'BOOKED' }))).code).toBe('VALIDATION');
    await loginAs('dr.karki');
    expect((await errorOf(() => api.booking.setStatus({ appointmentId: id }, { status: 'NO_SHOW' }))).code).toBe('FORBIDDEN');

    const pid = await asPatient(PT1);
    const past = await api.booking.myAppointments({ when: 'PAST' });
    expect(past.items.map((a) => a.id)).toContain(id);
    expect(past.items.every((a) => a.patientId === pid)).toBe(true);
    const upcoming = await api.booking.myAppointments();
    expect(upcoming.items.map((a) => a.id)).not.toContain(id);
  });
});
