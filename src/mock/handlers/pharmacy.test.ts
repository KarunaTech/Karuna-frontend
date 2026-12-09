import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../api/client';
import type { MedicineOrderDto } from '../../dto';
import { loadDb, saveDb } from '../db';
import { detailMessages } from '../../lib/errors';
import { errorOf, loginAs, setupMock } from '../testing';

const NOW = new Date('2026-12-06T04:00:00.000Z');
const KTM = 'hos-ktm';

beforeEach(() => {
  setupMock();
  globalThis.__karunNow = () => NOW;
});
afterEach(() => {
  globalThis.__karunNow = undefined;
});

/** A fresh non-prescription medicine with batches: 10 expiring sooner, 20 later and 5 already expired. */
async function stockedMedicine() {
  await loginAs('ktm.pharma');
  const med = await api.pharmacy.saveMedicine({ hospitalId: KTM }, { name: 'Testol', form: 'Tablet', strength: '1 mg', prescriptionRequired: false, pricePaisa: 250 });
  const late = await api.pharmacy.receiveBatch({ hospitalId: KTM }, { medicineId: med.id, batchNo: 'LATE', expiry: '2027-06-01', qty: 20 });
  const soon = await api.pharmacy.receiveBatch({ hospitalId: KTM }, { medicineId: med.id, batchNo: 'SOON', expiry: '2026-12-20', qty: 10 });
  const db = loadDb();
  db.batches.push({ id: 'bat-expired', medicineId: med.id, batchNo: 'OLD', expiry: '2026-12-01', qty: 5 });
  saveDb(db);
  return { med, late, soon };
}

async function qtys(medicineId: string) {
  const rows = await api.pharmacy.listBatches({ hospitalId: KTM }, { medicineId, includeEmpty: true });
  return Object.fromEntries(rows.map((b) => [b.batchNo, b.qty]));
}

function addOrder(medicineId: string, qty: number, extra: Partial<MedicineOrderDto> = {}): string {
  const db = loadDb();
  const id = `mo-test-${db.medicineOrders.length}`;
  db.medicineOrders.push({ id, hospitalId: KTM, patientId: 'pt-1', lines: [{ medicineId, qty }], status: 'PENDING', createdAt: NOW.toISOString(), ...extra });
  saveDb(db);
  return id;
}

describe('pharmacy', () => {
  it('a dispense short of usable stock tells the pharmacist why (field message the UI lists)', async () => {
    const { med } = await stockedMedicine();
    const orderId = addOrder(med.id, 31); // 30 usable, the expired batch does not count
    const err = await errorOf(() => api.pharmacy.dispense({ orderId }));
    expect(err.code).toBe('VALIDATION');
    expect(detailMessages(err)).toEqual([expect.stringContaining('Not enough usable stock of Testol')]);
  });

  it('over-the-counter sale of a prescriptionRequired medicine is PRESCRIPTION_REQUIRED', async () => {
    await loginAs('ktm.pharma');
    const meds = await api.pharmacy.listMedicines({ hospitalId: KTM });
    const rx = meds.find((m) => m.prescriptionRequired)!;
    const before = loadDb();
    const err = await errorOf(() => api.pharmacy.dispenseOverCounter({ hospitalId: KTM }, { patientId: 'pt-1', lines: [{ medicineId: rx.id, qty: 1 }] }));
    expect(err.code).toBe('PRESCRIPTION_REQUIRED');
    expect(loadDb().batches).toEqual(before.batches);
    expect(loadDb().invoices).toEqual(before.invoices);
  });

  it('dispensing 15 takes first-expiry-first, skips expired, one movement per batch', async () => {
    const { med } = await stockedMedicine();
    const orderId = addOrder(med.id, 15);
    const res = await api.pharmacy.dispense({ orderId });
    expect(await qtys(med.id)).toEqual({ SOON: 0, LATE: 15, OLD: 5 });
    const batches = loadDb().batches.filter((b) => b.medicineId === med.id);
    const moves = loadDb().movements.filter((m) => m.reason === 'DISPENSE' && batches.some((b) => b.id === m.batchId));
    expect(moves.map((m) => m.delta).sort((a, b) => a - b)).toEqual([-10, -5]);
    expect(res.allocations.map((a) => [a.batchNo, a.qty])).toEqual([['SOON', 10], ['LATE', 5]]);
    expect(res.allocations[0]).toMatchObject({ medicineId: med.id, expiry: expect.any(String) });
    expect(res.order.status).toBe('DISPENSED');
    expect(res.order.invoiceId).toBe(res.invoice.id);
    const line = res.invoice.lines.find((l) => l.kind === 'MEDICINE')!;
    expect(line).toMatchObject({ refId: med.id, qty: 15, unitPaisa: 250, amountPaisa: 3750 });
    expect(res.invoice.totalPaisa).toBe(res.invoice.lines.reduce((s, l) => s + l.amountPaisa, 0));
    expect(loadDb().auditLogs.some((a) => a.entity === 'MedicineOrder' && a.entityId === orderId)).toBe(true);
  });

  it('a batch expiring today is usable; one that expired yesterday is not', async () => {
    await loginAs('ktm.pharma');
    const med = await api.pharmacy.saveMedicine({ hospitalId: KTM }, { name: 'Edge', form: 'Tablet', strength: '1', prescriptionRequired: false, pricePaisa: 100 });
    await api.pharmacy.receiveBatch({ hospitalId: KTM }, { medicineId: med.id, batchNo: 'TODAY', expiry: '2026-12-06', qty: 3 });
    await api.pharmacy.dispense({ orderId: addOrder(med.id, 3) });
    expect(await qtys(med.id)).toEqual({ TODAY: 0 });
    const db = loadDb();
    db.batches.push({ id: 'bat-y', medicineId: med.id, batchNo: 'YEST', expiry: '2026-12-05', qty: 9 });
    saveDb(db);
    const err = await errorOf(() => api.pharmacy.dispense({ orderId: addOrder(med.id, 1) }));
    expect(err.code).toBe('VALIDATION');
  });

  it('insufficient stock is VALIDATION and nothing changes', async () => {
    const { med } = await stockedMedicine();
    const orderId = addOrder(med.id, 31);
    const before = loadDb();
    const err = await errorOf(() => api.pharmacy.dispense({ orderId }));
    expect(err.code).toBe('VALIDATION');
    const after = loadDb();
    expect(after.batches).toEqual(before.batches);
    expect(after.movements).toEqual(before.movements);
    expect(after.invoices).toEqual(before.invoices);
    expect(after.medicineOrders).toEqual(before.medicineOrders);
    expect(after.medicineOrders.find((o) => o.id === orderId)!.status).toBe('PENDING');
  });

  it('a second dispense of the same order is VALIDATION', async () => {
    const { med } = await stockedMedicine();
    const orderId = addOrder(med.id, 1);
    await api.pharmacy.dispense({ orderId });
    expect((await errorOf(() => api.pharmacy.dispense({ orderId }))).code).toBe('VALIDATION');
    expect(await qtys(med.id)).toMatchObject({ SOON: 9 });
  });

  it('prescription order goes on the appointment invoice; otherwise the open invoice, else a new one', async () => {
    const { med } = await stockedMedicine();
    const db = loadDb();
    const rx = db.prescriptions.find((p) => db.visits.find((v) => v.id === p.visitId)?.hospitalId === KTM)!;
    const visit = db.visits.find((v) => v.id === rx.visitId)!;
    const appt = db.appointments.find((a) => a.id === visit.appointmentId)!;
    const inv = db.invoices.find((i) => i.id === appt.invoiceId)!;
    const linesBefore = inv.lines.length;
    const oid = addOrder(med.id, 2, { patientId: appt.patientId, prescriptionId: rx.id });
    const res = await api.pharmacy.dispense({ orderId: oid });
    expect(res.invoice.id).toBe(inv.id);
    expect(res.invoice.lines).toHaveLength(linesBefore + 1);
    // patient with no open invoice gets a new one; a second sale reuses it while it is unpaid
    const db2 = loadDb();
    db2.invoices = db2.invoices.filter((i) => !(i.hospitalId === KTM && i.patientId === 'pt-3' && i.status === 'UNPAID'));
    saveDb(db2);
    const a = await api.pharmacy.dispenseOverCounter({ hospitalId: KTM }, { patientId: 'pt-3', lines: [{ medicineId: med.id, qty: 1 }] });
    const b = await api.pharmacy.dispenseOverCounter({ hospitalId: KTM }, { patientId: 'pt-3', lines: [{ medicineId: med.id, qty: 1 }] });
    expect(b.invoice.id).toBe(a.invoice.id);
    expect(b.invoice.lines.filter((l) => l.kind === 'MEDICINE')).toHaveLength(2);
    expect(a.order.status).toBe('DISPENSED');
  });

  it('over-the-counter sale without a patient is VALIDATION (an invoice needs a patient)', async () => {
    const { med } = await stockedMedicine();
    const err = await errorOf(() => api.pharmacy.dispenseOverCounter({ hospitalId: KTM }, { lines: [{ medicineId: med.id, qty: 1 }] }));
    expect(err.code).toBe('VALIDATION');
  });

  it('a prescription line covers a prescriptionRequired medicine over the counter', async () => {
    await loginAs('ktm.pharma');
    const db = loadDb();
    const rx = db.prescriptions.find((p) => db.visits.find((v) => v.id === p.visitId)?.hospitalId === KTM)!;
    const visit = db.visits.find((v) => v.id === rx.visitId)!;
    const line = rx.lines[0];
    const res = await api.pharmacy.dispenseOverCounter({ hospitalId: KTM }, { patientId: visit.patientId, prescriptionId: rx.id, lines: [{ medicineId: line.medicineId, qty: 1 }] });
    expect(res.order.prescriptionId).toBe(rx.id);
  });

  it('another hospital gets TENANT_FORBIDDEN for orders and batches; stock changes are audited', async () => {
    const { med, late } = await stockedMedicine();
    const orderId = addOrder(med.id, 1);
    await loginAs('ltp.pharma');
    expect((await errorOf(() => api.pharmacy.dispense({ orderId }))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.pharmacy.adjustStock({ batchId: late.id }, { delta: -1, reason: 'ADJUST' }))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.pharmacy.listBatches({ hospitalId: KTM }))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.pharma');
    const adj = await api.pharmacy.adjustStock({ batchId: late.id }, { delta: -4, reason: 'EXPIRE', note: 'broken' });
    expect(adj.qty).toBe(16);
    expect((await errorOf(() => api.pharmacy.adjustStock({ batchId: late.id }, { delta: -17, reason: 'ADJUST' }))).code).toBe('VALIDATION');
    const page = await api.pharmacy.movements({ hospitalId: KTM }, { batchId: late.id });
    expect(page.items.map((m) => m.reason).sort()).toEqual(['EXPIRE', 'RECEIVE']);
    const entities = loadDb().auditLogs.map((a) => a.entity);
    expect(entities).toEqual(expect.arrayContaining(['Medicine', 'StockBatch']));
  });

  it('orders queue lists PENDING by default', async () => {
    await loginAs('ktm.pharma');
    const q = await api.pharmacy.orders({ hospitalId: KTM });
    expect(q.length).toBeGreaterThan(0);
    expect(q.every((o) => o.status === 'PENDING' && o.hospitalId === KTM)).toBe(true);
  });
});
