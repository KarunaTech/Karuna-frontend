import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../api/client';
import type { AppointmentDto, AppointmentStatus, PaymentMethod } from '../../dto';
import { loadDb, saveDb } from '../db';
import { addDaysNpt, nptToday } from '../../lib/time';
import { errorOf, loginAs, setupMock } from '../testing';

beforeEach(() => {
  setupMock();
  globalThis.__karunNow = () => new Date('2026-12-06T04:00:00.000Z');
});
afterEach(() => {
  globalThis.__karunNow = undefined;
});

describe('audit log', () => {
  it('client admin sees only own hospital rows; platform sees all', async () => {
    await loginAs('ktm.pharma');
    await api.pharmacy.saveMedicine({ hospitalId: 'hos-ktm' }, { name: 'KtmOnly', form: 'T', strength: '1', prescriptionRequired: false, pricePaisa: 100 });
    await loginAs('ltp.pharma');
    await api.pharmacy.saveMedicine({ hospitalId: 'hos-ltp' }, { name: 'LtpOnly', form: 'T', strength: '1', prescriptionRequired: false, pricePaisa: 100 });
    await loginAs('ktm.admin');
    const mine = await api.admin.auditLog({ hospitalId: 'hos-ktm' }, { size: 100 });
    expect(mine.items.length).toBeGreaterThan(0);
    expect(mine.items.every((r) => r.hospitalId === 'hos-ktm')).toBe(true);
    expect(mine.items.some((r) => r.entity === 'Medicine')).toBe(true);
    expect((await errorOf(() => api.admin.auditLog({ hospitalId: 'hos-ltp' }))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.admin.platformAuditLog())).code).toBe('FORBIDDEN');
    await loginAs('platform');
    const all = await api.admin.platformAuditLog({ size: 100 });
    expect([...new Set(all.items.map((r) => r.hospitalId))]).toEqual(expect.arrayContaining(['hos-ktm', 'hos-ltp']));
    const ltp = await api.admin.platformAuditLog({ hospitalId: 'hos-ltp', size: 100 });
    expect(ltp.items.every((r) => r.hospitalId === 'hos-ltp')).toBe(true);
  });
});

describe('report', () => {
  it('counts per department and sums net revenue per method for the Nepal date range only', async () => {
    await loginAs('ktm.admin');
    const db = loadDb();
    const [d1, d2] = db.departments.filter((d) => d.hospitalId === 'hos-ktm');
    const asg = db.assignments.find((a) => a.departmentId === d1.id) ?? db.assignments[0];
    db.appointments = db.appointments.filter((a) => a.hospitalId !== 'hos-ktm');
    db.payments = [];
    db.refunds = [];
    const inv = db.invoices.find((i) => i.hospitalId === 'hos-ktm')!;
    const appt = (n: number, dep: string, start: string, status: AppointmentStatus): AppointmentDto =>
      ({ id: `ap-r${n}`, ref: `R${n}`, hospitalId: 'hos-ktm', departmentId: dep, doctorProfileId: asg.doctorProfileId, assignmentId: asg.id, patientId: 'pt-1', start, end: start, status, source: 'WALK_IN', invoiceId: inv.id }) as AppointmentDto;
    db.appointments.push(
      appt(1, d1.id, '2026-11-30T18:15:00.000Z', 'COMPLETED'), // 2026-12-01 00:00 NPT: in
      appt(2, d1.id, '2026-12-02T05:00:00.000Z', 'NO_SHOW'),
      appt(3, d1.id, '2026-12-02T06:00:00.000Z', 'CANCELLED'), // excluded
      appt(4, d2.id, '2026-12-03T18:14:59.000Z', 'BOOKED'), // 2026-12-03 23:59:59 NPT: in
      appt(5, d2.id, '2026-12-03T18:15:00.000Z', 'BOOKED'), // 12-04 NPT: out
      appt(6, d2.id, '2026-11-30T18:14:59.000Z', 'BOOKED'), // 11-30 NPT: out
    );
    const pay = (id: string, method: PaymentMethod, amountPaisa: number, at: string) => db.payments.push({ id, invoiceId: inv.id, method, amountPaisa, status: 'SUCCESS', at });
    pay('p-in-1', 'CASH', 1000, '2026-11-30T18:15:00.000Z');
    pay('p-in-2', 'CASH', 500, '2026-12-03T18:14:59.000Z');
    pay('p-in-3', 'ESEWA', 700, '2026-12-02T05:00:00.000Z');
    pay('p-out-1', 'CASH', 90000, '2026-11-30T18:14:59.000Z');
    pay('p-out-2', 'ESEWA', 90000, '2026-12-03T18:15:00.000Z');
    db.refunds.push({ id: 'rf-in', paymentId: 'p-in-3', amountPaisa: 200, reason: 'x', at: '2026-12-02T06:00:00.000Z' });
    db.refunds.push({ id: 'rf-out', paymentId: 'p-in-1', amountPaisa: 400, reason: 'x', at: '2026-12-03T18:15:00.000Z' });
    saveDb(db);

    const rep = await api.admin.report({ hospitalId: 'hos-ktm' }, { from: '2026-12-01', to: '2026-12-03' });
    const byDep = Object.fromEntries(rep.appointmentsByDepartment.map((r) => [r.key, r.count]));
    expect(byDep[d1.id]).toBe(2);
    expect(byDep[d2.id]).toBe(1);
    expect(rep.revenueByMethodPaisa).toEqual({ CASH: 1500, ESEWA: 500, KHALTI: 0, FONEPAY: 0 });
    expect(rep.noShowRate).toBeCloseTo(1 / 3);
    expect((await errorOf(() => api.admin.report({ hospitalId: 'hos-ktm' }, { from: '2026-12-04', to: '2026-12-01' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.admin.report({ hospitalId: 'hos-ltp' }, { from: '2026-12-01', to: '2026-12-03' }))).code).toBe('TENANT_FORBIDDEN');
  });
});

describe('platform admin tools', () => {
  it('lists notifications (platform only) and resets demo data', async () => {
    await loginAs('platform');
    const db = loadDb();
    db.notifications.push({ id: 'n1', channel: 'SMS', to: '98', template: 'T', status: 'QUEUED', createdAt: '2026-12-06T00:00:00.000Z' });
    db.medicines.push({ id: 'junk', hospitalId: 'hos-ktm', name: 'Junk', form: 'x', strength: 'x', prescriptionRequired: false, pricePaisa: 1 });
    saveDb(db);
    const n = await api.admin.notifications({ channel: 'SMS' });
    expect(n.total).toBe(1);
    expect(await api.admin.resetDemo()).toEqual({ ok: true });
    const fresh = loadDb();
    expect(fresh.medicines.some((m) => m.id === 'junk')).toBe(false);
    expect(fresh.notifications).toEqual([]);
    // the browser's device is registered again, so the platform admin can log back in
    await loginAs('platform');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.admin.resetDemo())).code).toBe('FORBIDDEN');
  });
});

describe('department overview', () => {
  it('the head sees today, the period per day and per doctor; other heads and hospitals cannot', async () => {
    await loginAs('ktm.head.cardio');
    const cardio = 'dep-ktm-cardio';
    const to = nptToday(new Date('2026-12-06T04:00:00.000Z'));
    const from = addDaysNpt(to, -29);
    const o = await api.admin.departmentOverview({ departmentId: cardio }, { from, to });
    expect(o.byDay).toHaveLength(30);
    expect(o.byDay[0].date).toBe(from);
    expect(o.period.total).toBe(o.byDay.reduce((n, d) => n + d.counts.total, 0));
    expect(o.byDoctor.map((d) => d.doctorProfileId).sort()).toEqual(['dp-karki', 'dp-shrestha']);
    expect(o.period.completed).toBeGreaterThan(0); // seeded past visits
    expect(o.revenuePaisa).toBeGreaterThan(0);
    expect((await errorOf(() => api.admin.departmentOverview({ departmentId: 'dep-ktm-peds' }, { from, to }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.admin.departmentOverview({ departmentId: cardio }, { from: to, to: from }))).code).toBe('VALIDATION');
    await loginAs('ktm.admin');
    expect((await api.admin.departmentOverview({ departmentId: cardio }, { from, to })).period.total).toBe(o.period.total);
    await loginAs('ltp.admin');
    expect((await errorOf(() => api.admin.departmentOverview({ departmentId: cardio }, { from, to }))).code).toBe('TENANT_FORBIDDEN');
  });
});

describe('audit log names', () => {
  it('rows carry the acting user\'s and the patient\'s names', async () => {
    await loginAs('ktm.admin');
    const page = await api.admin.auditLog({ hospitalId: 'hos-ktm' }, { size: 100 });
    const login = page.items.find((r) => r.action === 'LOGIN');
    expect(login?.userName).toBe('Ramesh Pradhan');
    const db = loadDb();
    db.auditLogs.push({ id: 'aud-x', at: new Date('2026-12-06T03:00:00.000Z').toISOString(), userId: 'usr-ktm-desk1', hospitalId: 'hos-ktm', action: 'READ', entity: 'Patient', entityId: 'pt-1', patientId: 'pt-1' });
    saveDb(db);
    const row = (await api.admin.auditLog({ hospitalId: 'hos-ktm' }, { size: 100 })).items.find((r) => r.id === 'aud-x')!;
    expect(row).toMatchObject({ userName: 'Mina Rijal', patientName: 'Ramesh Koirala' });
    expect(loadDb().auditLogs.find((r) => r.id === 'aud-x')!.userName).toBeUndefined(); // names are not stored
  });
});
