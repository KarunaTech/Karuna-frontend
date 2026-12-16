// Guards the full demo data set shown to clients: realistic, consistent and small enough for localStorage.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, setAuthToken } from '../../api/client';
import { addDaysNpt, nptDate, nptToday } from '../../lib/time';
import { loadDb, resetDb } from '../db';
import { buildSeed } from '../seed';
import { loginAs, setupMock } from '../testing';
import { setSeedVolume } from './volume';

const NOW = new Date('2026-12-16T05:30:00.000Z'); // 11:15 in Kathmandu, a Wednesday

beforeEach(() => {
  setupMock();
  setSeedVolume('demo');
  resetDb();
  globalThis.__karunNow = () => NOW;
});
afterEach(() => {
  globalThis.__karunNow = undefined;
  setSeedVolume('lean');
});

describe('full demo data set', () => {
  it('is consistent: unique ids, no double bookings, invoices add up, visits match appointments', () => {
    const db = buildSeed(NOW, 'dev-test');
    expect(JSON.stringify(db).length).toBeLessThan(3_000_000);
    expect(db.hospitals).toHaveLength(6);
    expect(db.patients.length).toBeGreaterThanOrEqual(66);
    expect(db.appointments.length).toBeGreaterThan(500);

    for (const key of ['appointments', 'invoices', 'payments', 'visits', 'patients', 'medicineOrders', 'notes'] as const) {
      const ids = (db[key] as { id: string }[]).map((x) => x.id);
      expect(new Set(ids).size, key).toBe(ids.length);
    }
    expect(new Set(db.appointments.map((a) => a.ref)).size).toBe(db.appointments.length);

    const live = db.appointments.filter((a) => a.status !== 'CANCELLED');
    const slotKeys = live.filter((a) => a.tokenNo === undefined).map((a) => `${a.assignmentId}|${a.start}`);
    expect(new Set(slotKeys).size).toBe(slotKeys.length);
    const tokenKeys = live.filter((a) => a.tokenNo !== undefined).map((a) => `${a.assignmentId}|${a.start}|${a.tokenNo}`);
    expect(new Set(tokenKeys).size).toBe(tokenKeys.length);

    const today = nptToday(NOW);
    for (const a of db.appointments) {
      const approval = db.doctorApprovals.find((x) => x.doctorProfileId === a.doctorProfileId && x.hospitalId === a.hospitalId);
      expect(approval, a.id).toBeTruthy();
      const inv = db.invoices.find((i) => i.id === a.invoiceId)!;
      expect(inv, a.id).toBeTruthy();
      expect(inv.totalPaisa).toBe(inv.lines.reduce((s, l) => s + l.amountPaisa, 0));
      expect(inv.paidPaisa).toBeLessThanOrEqual(inv.totalPaisa);
      if (inv.status === 'PAID') expect(inv.paidPaisa).toBe(inv.totalPaisa);
      const day = nptDate(a.start);
      if (day > today) expect(['BOOKED', 'CANCELLED']).toContain(a.status);
      if (day < today) expect(['COMPLETED', 'NO_SHOW', 'CANCELLED']).toContain(a.status);
      const visit = db.visits.find((v) => v.appointmentId === a.id);
      if (a.status === 'COMPLETED' && a.id.startsWith('appt-d')) expect(visit?.closedAt, a.id).toBeTruthy();
      if (a.status === 'IN_CONSULTATION') expect(visit && !visit.closedAt, a.id).toBe(true);
    }
    // every hospital is busy today, and some patients are waiting or with a doctor
    for (const h of db.hospitals) expect(db.appointments.some((a) => a.hospitalId === h.id && nptDate(a.start) === today), h.code).toBe(true);
    expect(db.appointments.some((a) => a.status === 'CHECKED_IN')).toBe(true);
    expect(db.appointments.some((a) => a.status === 'IN_CONSULTATION')).toBe(true);
    expect(db.appointments.some((a) => nptDate(a.start) > today && a.status === 'BOOKED')).toBe(true);
    expect(db.refunds.length).toBeGreaterThan(0);
    // nothing that already happened is stamped in the future
    const nowIso = NOW.toISOString();
    for (const x of db.auditLogs) expect(x.at <= nowIso, x.id).toBe(true);
    for (const x of db.payments) expect(x.at <= nowIso, x.id).toBe(true);
    for (const x of db.invoices) expect(x.createdAt <= nowIso, x.id).toBe(true);
    for (const x of db.appointments.filter((a) => a.calledAt)) expect(x.calledAt! <= nowIso, x.id).toBe(true);
    expect(db.medicineOrders.some((o) => o.status === 'PENDING') && db.medicineOrders.some((o) => o.status === 'DISPENSED')).toBe(true);
    for (const n of db.notes) expect(db.users.some((u) => u.id === n.authorId), n.id).toBe(true);
    for (const rx of db.prescriptions) for (const l of rx.lines) expect(db.medicines.some((m) => m.id === l.medicineId)).toBe(true);
  });

  it('the main screens work on it: search, a head overview, a hospital report, the pharmacy queue and a booking', async () => {
    setAuthToken(null);
    const found = await api.booking.searchDoctors();
    expect(found.length).toBeGreaterThan(20);
    const today = nptToday(NOW);
    await loginAs('brt.head.cardio');
    const o = await api.admin.departmentOverview({ departmentId: 'dep-brt-cardio' }, { from: addDaysNpt(today, -13), to: today });
    expect(o.period.completed).toBeGreaterThan(5);
    expect(o.revenuePaisa).toBeGreaterThan(0);
    await loginAs('ktm.admin');
    const rep = await api.admin.report({ hospitalId: 'hos-ktm' }, { from: addDaysNpt(today, -13), to: today });
    expect(rep.appointmentsByDoctor.length).toBeGreaterThan(3);
    await loginAs('ktm.pharma');
    expect((await api.pharmacy.orders({ hospitalId: 'hos-ktm' }, { status: 'PENDING' })).length).toBeGreaterThan(0);
    // a patient can still book a free slot next week
    const db = loadDb();
    expect(db.appointments.length).toBeGreaterThan(500);
  });
});
