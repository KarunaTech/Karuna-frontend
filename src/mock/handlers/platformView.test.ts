// The platform admin's read-only view of everything in one hospital.
import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../api/client';
import { errorOf, loadDb, loginAs, setupMock } from '../testing';
import { knownHere } from './patients';
import type { MockCtx } from '../ctx';

beforeEach(() => setupMock());

const KTM = { hospitalId: 'hos-ktm' };
const known = () => knownHere({ db: loadDb() } as MockCtx, 'hos-ktm');

describe('platform admin: one hospital in full', () => {
  it('reads desks, doctors, invoices, pharmacy, lab tests and leave', async () => {
    await loginAs('platform');
    const db = loadDb();
    const here = <T extends { hospitalId: string }>(rows: T[]) => rows.filter((r) => r.hospitalId === 'hos-ktm').length;
    expect(await api.hospital.listDesks(KTM)).toHaveLength(here(db.desks));
    expect(await api.doctor.hospitalDoctors(KTM)).toHaveLength(here(db.doctorApprovals));
    expect(await api.pharmacy.listMedicines(KTM)).toHaveLength(here(db.medicines));
    expect((await api.pharmacy.listBatches(KTM, { includeEmpty: true })).length).toBeGreaterThan(0);
    expect((await api.pharmacy.movements(KTM)).page).toBe(0);
    expect(Array.isArray(await api.pharmacy.orders(KTM, { status: 'DISPENSED' }))).toBe(true);
    expect(await api.clinical.listLabTests(KTM)).toHaveLength(here(db.labTests));
    expect(Array.isArray(await api.doctor.listLeaves({ doctorProfileId: db.doctorProfiles[0].id }))).toBe(true);
    const invoices = await api.billing.listInvoices(KTM);
    expect(invoices.total).toBe(here(db.invoices));
    const first = invoices.items[0];
    expect(first.patientName).toBe(db.patients.find((p) => p.id === first.patientId)?.name);
    expect((await api.billing.getInvoice({ invoiceId: first.id })).invoice.id).toBe(first.id);
    // The name is joined when reading, not stored.
    expect(loadDb().invoices.some((i) => 'patientName' in i)).toBe(false);
  });

  it('lists every patient of the hospital, and only those', async () => {
    await loginAs('platform');
    const all = await api.patients.search(KTM, { size: 100 });
    expect(all.total).toBe(known().size);
    const outsider = loadDb().patients.find((p) => !known().has(p.id));
    expect(outsider).toBeDefined();
    expect((await api.patients.search(KTM, { phone: outsider!.phone })).total).toBe(0);
    expect((await errorOf(() => api.patients.get({ ...KTM, patientId: outsider!.id }))).code).toBe('NOT_FOUND');
    expect((await errorOf(() => api.clinical.patientHistory({ ...KTM, patientId: outsider!.id }))).code).toBe('NOT_FOUND');
  });

  it("sees a patient's visits at this hospital only, even with a consent, and it is audited", async () => {
    const visit = loadDb().visits.find((v) => v.hospitalId === 'hos-ktm' && loadDb().visits.some((o) => o.patientId === v.patientId && o.hospitalId !== 'hos-ktm')) ?? loadDb().visits.find((v) => v.hospitalId === 'hos-ktm')!;
    await loginAs('platform');
    const history = await api.clinical.patientHistory({ ...KTM, patientId: visit.patientId });
    expect(history.access).toBe('HOSPITAL');
    expect(history.visits.length).toBeGreaterThan(0);
    expect(history.visits.every((v) => v.visit.hospitalId === 'hos-ktm')).toBe(true);
    expect(loadDb().auditLogs.some((l) => l.action === 'READ' && l.entity === 'PatientHistory' && l.patientId === visit.patientId && l.hospitalId === 'hos-ktm')).toBe(true);
  });

  it('lists the hospital appointments, newest first, with filters', async () => {
    await loginAs('platform');
    const mine = loadDb().appointments.filter((a) => a.hospitalId === 'hos-ktm');
    const all = await api.booking.hospitalAppointments(KTM, { size: 100 });
    expect(all.total).toBe(mine.length);
    expect(all.items.map((a) => a.start)).toEqual([...all.items.map((a) => a.start)].sort().reverse());
    const one = mine[0];
    const filtered = await api.booking.hospitalAppointments(KTM, { patientId: one.patientId, departmentId: one.departmentId, doctorProfileId: one.doctorProfileId, status: one.status });
    expect(filtered.items.map((a) => a.id)).toContain(one.id);
    expect(filtered.items.every((a) => a.patientId === one.patientId && a.doctorProfileId === one.doctorProfileId)).toBe(true);
    await loginAs('ktm.admin');
    expect((await api.booking.hospitalAppointments(KTM)).total).toBe(mine.length);
    expect((await errorOf(() => api.booking.hospitalAppointments({ hospitalId: 'hos-pkr' }))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.desk1');
    expect((await errorOf(() => api.booking.hospitalAppointments(KTM))).code).toBe('FORBIDDEN');
  });

  it('may not change any of it', async () => {
    await loginAs('platform');
    const db = loadDb();
    const invoice = db.invoices.find((i) => i.hospitalId === 'hos-ktm')!;
    const codes = await Promise.all([
      errorOf(() => api.billing.recordPayment({ invoiceId: invoice.id }, { method: 'CASH', amountPaisa: 100 })),
      errorOf(() => api.patients.create(KTM, { name: 'X', phone: '9800000009' })),
      errorOf(() => api.hospital.createDesk(KTM, { name: 'X' })),
      errorOf(() => api.pharmacy.adjustStock({ batchId: db.batches[0].id }, { delta: 1, reason: 'ADJUST' })),
      errorOf(() => api.clinical.getVisit({ visitId: db.visits[0].id })),
    ]);
    expect(codes.map((e) => e.code)).toEqual(Array(5).fill('FORBIDDEN'));
  });
});
