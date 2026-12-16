import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, setAuthToken } from '../../api/client';
import { instantFromNpt } from '../../lib/time';
import { loadDb } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';

/** Sunday 2026-12-06 05:45 NPT; Monday 2026-12-07 is the visit day. */
const T0 = '2026-12-06T00:00:00.000Z';
const MON = '2026-12-07';

beforeEach(() => {
  setupMock();
  globalThis.__karunNow = () => new Date(T0);
});
afterEach(() => {
  globalThis.__karunNow = undefined;
});

async function asPatient(phone: string) {
  const s = await api.auth.patientVerifyOtp({ phone, otp: '123456' });
  setAuthToken(s.token);
  return s.user.id;
}

/** Patient 9841100001 pays for a Shrestha (KTM cardiology) slot and the desk checks them in; returns the appointment id. */
async function checkedIn(hhmm = '10:00', phone = '9841100001') {
  const patientId = await asPatient(phone);
  const hold = await api.booking.createHold({ assignmentId: 'as-shrestha-1', start: instantFromNpt(MON, hhmm), patientId });
  const { appointment } = await api.booking.confirm({ holdId: hold.id, payment: { method: 'ESEWA' } });
  await loginAs('ktm.desk1');
  await api.booking.checkIn({ appointmentId: appointment.id });
  return appointment;
}

async function openVisit() {
  const appt = await checkedIn();
  await loginAs('dr.shrestha');
  const visit = await api.clinical.startVisit({ appointmentId: appt.id });
  return { appt, visit };
}

describe('visit lifecycle', () => {
  it('startVisit moves the appointment to IN_CONSULTATION and is idempotent', async () => {
    const { appt, visit } = await openVisit();
    expect(visit).toMatchObject({ appointmentId: appt.id, hospitalId: 'hos-ktm', doctorProfileId: 'dp-shrestha', patientId: appt.patientId, startedAt: T0 });
    expect(loadDb().appointments.find((a) => a.id === appt.id)!.status).toBe('IN_CONSULTATION');
    const again = await api.clinical.startVisit({ appointmentId: appt.id });
    expect(again.id).toBe(visit.id);
    expect(loadDb().visits.filter((v) => v.appointmentId === appt.id)).toHaveLength(1);
  });

  it('startVisit refuses a booked appointment', async () => {
    const patientId = await asPatient('9841100001');
    const hold = await api.booking.createHold({ assignmentId: 'as-shrestha-1', start: instantFromNpt(MON, '10:00'), patientId });
    const { appointment } = await api.booking.confirm({ holdId: hold.id, payment: { method: 'ESEWA' } });
    await loginAs('dr.shrestha');
    expect((await errorOf(() => api.clinical.startVisit({ appointmentId: appointment.id }))).code).toBe('VALIDATION');
  });

  it('closeVisit completes the appointment and every later write except the prescription is VALIDATION', async () => {
    const { appt, visit } = await openVisit();
    const closed = await api.clinical.closeVisit({ visitId: visit.id });
    expect(closed.closedAt).toBe(T0);
    expect(loadDb().appointments.find((a) => a.id === appt.id)!.status).toBe('COMPLETED');
    const id = { visitId: visit.id };
    const writes = [
      () => api.clinical.recordVitals(id, { pulse: 70 }),
      () => api.clinical.saveNote(id, { text: 'late' }),
      () => api.clinical.addDiagnosis(id, { text: 'late' }),
      () => api.clinical.orderLabs(id, { tests: ['CBC'] }),
      () => api.clinical.closeVisit(id),
    ];
    for (const w of writes) expect((await errorOf(w)).code).toBe('VALIDATION');
  });

  it('getVisit gathers vitals, latest note, diagnoses, prescription and labs', async () => {
    const { visit } = await openVisit();
    const id = { visitId: visit.id };
    await api.clinical.recordVitals(id, { bpSys: 120, bpDia: 80, pulse: 72 });
    await api.clinical.saveNote(id, { text: 'one' });
    await api.clinical.saveNote(id, { text: 'two' });
    await api.clinical.addDiagnosis(id, { code: 'I10', text: 'Essential hypertension' });
    const detail = await api.clinical.getVisit(id);
    expect(detail.patient.id).toBe(visit.patientId);
    expect(detail.vitals).toMatchObject({ visitId: visit.id, bpSys: 120, recordedAt: T0 });
    expect(detail.note).toMatchObject({ version: 2, text: 'two' });
    expect(detail.diagnoses).toHaveLength(1);
    expect(detail.labOrders).toEqual([]);
  });
});

describe('notes', () => {
  it('saving a note twice yields versions 1 and 2 and keeps both unchanged', async () => {
    const { visit } = await openVisit();
    const id = { visitId: visit.id };
    const n1 = await api.clinical.saveNote(id, { text: 'first' });
    const n2 = await api.clinical.saveNote(id, { text: 'second' });
    expect([n1.version, n2.version]).toEqual([1, 2]);
    const versions = await api.clinical.noteVersions(id);
    expect(versions.map((n) => [n.version, n.text])).toEqual([[2, 'second'], [1, 'first']]);
    expect(versions.find((n) => n.version === 1)).toEqual(n1);
    expect(n1.authorId).toBe(loadDb().users.find((u) => u.email === 'dr.shrestha@karuna.test')!.id);
  });

  it('rejects an empty note', async () => {
    const { visit } = await openVisit();
    expect((await errorOf(() => api.clinical.saveNote({ visitId: visit.id }, { text: '  ' }))).code).toBe('VALIDATION');
  });
});

describe('who may write', () => {
  it('only the visit doctor may write; another doctor of the hospital gets FORBIDDEN, another hospital TENANT_FORBIDDEN', async () => {
    const { appt, visit } = await openVisit();
    await loginAs('dr.karki');
    expect((await errorOf(() => api.clinical.saveNote({ visitId: visit.id }, { text: 'x' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.clinical.recordVitals({ visitId: visit.id }, { pulse: 70 }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.clinical.startVisit({ appointmentId: appt.id }))).code).toBe('FORBIDDEN');
    await loginAs('dr.joshi');
    expect((await errorOf(() => api.clinical.saveNote({ visitId: visit.id }, { text: 'x' }))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.clinical.getVisit({ visitId: visit.id }))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.desk1');
    expect((await errorOf(() => api.clinical.saveNote({ visitId: visit.id }, { text: 'x' }))).code).toBe('FORBIDDEN');
    expect(loadDb().notes.filter((n) => n.visitId === visit.id)).toHaveLength(0);
  });

  it('writes leave audit rows with the patient', async () => {
    const { visit } = await openVisit();
    const before = loadDb().auditLogs.length;
    await api.clinical.saveNote({ visitId: visit.id }, { text: 'x' });
    await api.clinical.recordVitals({ visitId: visit.id }, { pulse: 70 });
    const rows = loadDb().auditLogs.slice(before);
    expect(rows.map((r) => r.entity)).toEqual(['ClinicalNote', 'Vitals']);
    for (const r of rows) expect(r).toMatchObject({ patientId: visit.patientId, hospitalId: 'hos-ktm' });
  });
});

describe('prescription and labs', () => {
  it('savePrescription creates a PENDING medicine order for the hospital and updates it on re-save', async () => {
    const { visit } = await openVisit();
    const id = { visitId: visit.id };
    const lines = [{ medicineId: 'med-ktm-0', dose: '500 mg', frequency: '1-1-1', days: 3, qty: 9 }];
    const rx = await api.clinical.savePrescription(id, { lines });
    const orders = loadDb().medicineOrders.filter((o) => o.prescriptionId === rx.id);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ hospitalId: 'hos-ktm', patientId: visit.patientId, status: 'PENDING', lines: [{ medicineId: 'med-ktm-0', qty: 9 }] });
    const rx2 = await api.clinical.savePrescription(id, { lines: [{ ...lines[0], qty: 12 }] });
    expect(rx2.id).toBe(rx.id);
    const after = loadDb().medicineOrders.filter((o) => o.prescriptionId === rx.id);
    expect(after).toHaveLength(1);
    expect(after[0].lines[0].qty).toBe(12);
  });

  it('rejects a medicine of another hospital and bad quantities', async () => {
    const { visit } = await openVisit();
    const line = { medicineId: 'med-ltp-0', dose: '500 mg', frequency: '1-1-1', days: 3, qty: 9 };
    expect((await errorOf(() => api.clinical.savePrescription({ visitId: visit.id }, { lines: [line] }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.clinical.savePrescription({ visitId: visit.id }, { lines: [{ ...line, medicineId: 'med-ktm-0', qty: 0 }] }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.clinical.savePrescription({ visitId: visit.id }, { lines: [] }))).code).toBe('VALIDATION');
  });

  it('orderLabs adds LAB lines at the lab price and reopens a paid invoice; resultLab fills the result', async () => {
    const { appt, visit } = await openVisit();
    const before = loadDb().invoices.find((i) => i.id === appt.invoiceId)!;
    expect(before.status).toBe('PAID');
    const prices = loadDb().labTests.filter((t) => t.hospitalId === 'hos-ktm');
    const cbc = prices.find((t) => t.code === 'CBC')!.pricePaisa;
    const lipid = prices.find((t) => t.code === 'LIPID')!.pricePaisa;
    const lab = await api.clinical.orderLabs({ visitId: visit.id }, { tests: ['CBC', 'LIPID'] });
    expect(lab).toMatchObject({ visitId: visit.id, tests: ['CBC', 'LIPID'], status: 'ORDERED' });
    const inv = loadDb().invoices.find((i) => i.id === appt.invoiceId)!;
    const labLines = inv.lines.filter((l) => l.kind === 'LAB');
    expect(labLines.map((l) => [l.refId, l.unitPaisa, l.amountPaisa])).toEqual([[lab.id, cbc, cbc], [lab.id, lipid, lipid]]);
    expect(inv.totalPaisa).toBe(before.totalPaisa + cbc + lipid);
    expect(inv.paidPaisa).toBe(before.paidPaisa);
    expect(inv.status).toBe('UNPAID');
    expect(inv.totalPaisa).toBe(inv.lines.reduce((s, l) => s + l.amountPaisa, 0));

    const done = await api.clinical.resultLab({ labOrderId: lab.id }, { resultText: 'Normal' });
    expect(done).toMatchObject({ status: 'RESULTED', resultText: 'Normal' });
    expect((await api.clinical.getVisit({ visitId: visit.id })).labOrders[0].status).toBe('RESULTED');
  });

  it('orderLabs rejects unknown tests', async () => {
    const { visit } = await openVisit();
    expect((await errorOf(() => api.clinical.orderLabs({ visitId: visit.id }, { tests: ['NOPE'] }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.clinical.orderLabs({ visitId: visit.id }, { tests: [] }))).code).toBe('VALIDATION');
  });

  it('the visit doctor can write and edit the prescription after closeVisit until the pharmacy dispenses it', async () => {
    const { visit } = await openVisit();
    const id = { visitId: visit.id };
    const line = { medicineId: 'med-ktm-0', dose: '500 mg', frequency: '1-0-1', days: 3, qty: 6 };
    await api.clinical.closeVisit(id);

    // Written for the first time after closing: the pharmacy still gets a PENDING order.
    const rx = await api.clinical.savePrescription(id, { lines: [line] });
    const orderOf = () => loadDb().medicineOrders.find((o) => o.prescriptionId === rx.id)!;
    expect(orderOf()).toMatchObject({ status: 'PENDING', lines: [{ medicineId: 'med-ktm-0', qty: 6 }] });
    expect((await api.clinical.getVisit(id)).medicineOrderStatus).toBe('PENDING');

    // Edited after closing: the same order is updated.
    await api.clinical.savePrescription(id, { lines: [{ ...line, qty: 12 }] });
    expect(orderOf().lines).toEqual([{ medicineId: 'med-ktm-0', qty: 12 }]);
    expect(loadDb().medicineOrders.filter((o) => o.prescriptionId === rx.id)).toHaveLength(1);

    // Another doctor still may not touch it.
    await loginAs('dr.karki');
    expect((await errorOf(() => api.clinical.savePrescription(id, { lines: [line] }))).code).toBe('FORBIDDEN');

    // Once dispensed it is locked.
    await loginAs('ktm.pharma');
    await api.pharmacy.dispense({ orderId: orderOf().id });
    await loginAs('dr.shrestha');
    expect((await api.clinical.getVisit(id)).medicineOrderStatus).toBe('DISPENSED');
    expect((await errorOf(() => api.clinical.savePrescription(id, { lines: [line] }))).code).toBe('VALIDATION');
  });

  it('resultLab works after closeVisit, but only once per order', async () => {
    const { visit } = await openVisit();
    const lab = await api.clinical.orderLabs({ visitId: visit.id }, { tests: ['CBC'] });
    await api.clinical.closeVisit({ visitId: visit.id });
    const done = await api.clinical.resultLab({ labOrderId: lab.id }, { resultText: 'Normal' });
    expect(done).toMatchObject({ status: 'RESULTED', resultText: 'Normal' });
    expect((await errorOf(() => api.clinical.resultLab({ labOrderId: lab.id }, { resultText: 'Changed' }))).code).toBe('VALIDATION');
    expect(loadDb().labOrders.find((l) => l.id === lab.id)!.resultText).toBe('Normal');
  });

  it('resultLab is for the visit doctor only', async () => {
    const { visit } = await openVisit();
    const lab = await api.clinical.orderLabs({ visitId: visit.id }, { tests: ['CBC'] });
    await loginAs('dr.karki');
    expect((await errorOf(() => api.clinical.resultLab({ labOrderId: lab.id }, { resultText: 'x' }))).code).toBe('FORBIDDEN');
  });
});

describe('history and consent', () => {
  const hospitalsOf = (h: { visits: { visit: { hospitalId: string } }[] }) => h.visits.map((v) => v.visit.hospitalId);

  it('hospital B sees hospital A visits only while the patient consents', async () => {
    // pt-2 (9851100002) has two seeded visits at Lalitpur (LTP) and none at Kathmandu (KTM).
    await loginAs('dr.shrestha');
    expect((await errorOf(() => api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-2' }))).code).toBe('NOT_FOUND');

    await asPatient('9851100002');
    const consent = await api.clinical.grantConsent({ hospitalId: 'hos-ktm' });
    expect(consent).toMatchObject({ patientId: 'pt-2', grantedToHospitalId: 'hos-ktm', active: true });
    await loginAs('dr.shrestha');
    const shared = await api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-2' });
    expect(shared.visits).toHaveLength(2);
    expect(shared.sharedFromHospitalIds).toEqual(expect.arrayContaining(['hos-ltp']));
    expect(shared.sharedFromHospitalIds).not.toContain('hos-ktm');
    expect(new Set(hospitalsOf(shared))).toEqual(new Set(['hos-ltp']));
    expect(shared.visits[0].hospitalName).toBeTruthy();
    expect(shared.visits[0].visit.startedAt >= shared.visits[1].visit.startedAt).toBe(true);
    expect(shared.visits[0].note).toBeTruthy();

    await asPatient('9851100002');
    const revoked = await api.clinical.revokeConsent({ consentId: consent.id });
    expect(revoked).toMatchObject({ active: false, revokedAt: T0 });
    await loginAs('dr.shrestha');
    expect((await errorOf(() => api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-2' }))).code).toBe('NOT_FOUND');
  });

  it('a treating doctor sees the full record from every hospital without consent; other doctors do not', async () => {
    // pt-2 (9851100002) has two seeded visits at Lalitpur and nothing at Kathmandu, and no consent for Kathmandu.
    const patientId = await asPatient('9851100002');
    const hold = await api.booking.createHold({ assignmentId: 'as-shrestha-1', start: instantFromNpt(MON, '11:00'), patientId });
    const { appointment } = await api.booking.confirm({ holdId: hold.id, payment: { method: 'ESEWA' } });

    await loginAs('dr.shrestha');
    const full = await api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-2' });
    expect(full.access).toBe('TREATING_DOCTOR');
    expect(full.visits).toHaveLength(2);
    expect(new Set(hospitalsOf(full))).toEqual(new Set(['hos-ltp']));
    expect(full.visits[0].note).toBeTruthy();
    expect(full.patient).toMatchObject({ id: 'pt-2', phone: '9851100002' });
    expect(loadDb().auditLogs.at(-1)).toMatchObject({ action: 'READ', entity: 'PatientHistory', patientId: 'pt-2', hospitalId: 'hos-ktm' });

    // Another Kathmandu doctor: the patient is now known here, but the Lalitpur visits stay hidden without consent.
    await loginAs('dr.karki');
    const other = await api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-2' });
    expect(other.access).toBe('HOSPITAL');
    expect(other.visits).toEqual([]);

    // A cancelled appointment does not make a treating doctor.
    await asPatient('9851100002');
    await api.booking.cancel({ appointmentId: appointment.id }, {});
    await loginAs('dr.shrestha');
    const after = await api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-2' });
    expect(after.access).toBe('HOSPITAL');
    expect(after.visits).toEqual([]);
  });

  it('patientHistory of a patient unknown at the hospital is NOT_FOUND unless they consented to it', async () => {
    await loginAs('dr.shrestha');
    // pt-1 has dealings at KTM, so the history is returned (and own visits show without consent).
    expect((await api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-1' })).patient.id).toBe('pt-1');
    expect((await errorOf(() => api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-2' }))).code).toBe('NOT_FOUND');
  });

  it('reading a visit, its note versions and restarting it each write a READ audit row with patient and hospital', async () => {
    const { appt, visit } = await openVisit();
    const before = loadDb().auditLogs.length;
    await api.clinical.getVisit({ visitId: visit.id });
    await api.clinical.noteVersions({ visitId: visit.id });
    await api.clinical.startVisit({ appointmentId: appt.id });
    const rows = loadDb().auditLogs.slice(before);
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(r).toMatchObject({ action: 'READ', patientId: appt.patientId, hospitalId: 'hos-ktm' });
  });

  it('a consent to another hospital does not widen this hospital, and own visits always show', async () => {
    await loginAs('dr.shrestha');
    // pt-4: Kathmandu visits plus a Pokhara visit shared with Kathmandu by seeded consent.
    const ktm = await api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-4' });
    expect(hospitalsOf(ktm).sort()).toEqual(['hos-ktm', 'hos-ktm', 'hos-pkr']);
    await loginAs('dr.joshi');
    expect((await errorOf(() => api.clinical.patientHistory({ hospitalId: 'hos-ltp', patientId: 'pt-4' }))).code).toBe('NOT_FOUND');
  });

  it('every patientHistory call writes an audit row carrying patientId', async () => {
    await loginAs('dr.shrestha');
    const before = loadDb().auditLogs.length;
    await api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-1' });
    await api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'pt-1' });
    const rows = loadDb().auditLogs.slice(before);
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r).toMatchObject({ patientId: 'pt-1', hospitalId: 'hos-ktm', entity: 'PatientHistory', userId: loadDb().users.find((u) => u.email === 'dr.shrestha@karuna.test')!.id });
  });

  it('patientHistory is scoped by the path hospital', async () => {
    await loginAs('dr.shrestha');
    expect((await errorOf(() => api.clinical.patientHistory({ hospitalId: 'hos-ltp', patientId: 'pt-1' }))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.clinical.patientHistory({ hospitalId: 'hos-ktm', patientId: 'nobody' }))).code).toBe('NOT_FOUND');
  });

  it('myRecords returns the patient own visits across hospitals', async () => {
    await asPatient('9851100002');
    const mine = await api.clinical.myRecords();
    expect(mine.patient.id).toBe('pt-2');
    expect(hospitalsOf(mine)).toEqual(['hos-ltp', 'hos-ltp']);
    await asPatient('9841100001');
    const lines = (await api.clinical.myRecords()).visits.flatMap((v) => v.prescription?.lines ?? []);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.medicineName.length > 0)).toBe(true);
    expect(lines.map((l) => l.medicineName)).toContain('Aspirin');
    await asPatient('9851100002');
    await asPatient('9841100004');
    expect(new Set(hospitalsOf(await api.clinical.myRecords()))).toEqual(new Set(['hos-ktm', 'hos-pkr']));
  });

  it('only the patient manages consent: own list, no duplicates, not another patient consent', async () => {
    await asPatient('9851100002');
    const list = await api.clinical.listConsents();
    expect(list.map((c) => c.id)).toContain('consent-seed-2');
    const c1 = await api.clinical.grantConsent({ hospitalId: 'hos-pkr' });
    const c2 = await api.clinical.grantConsent({ hospitalId: 'hos-pkr' });
    expect(c2.id).toBe(c1.id);
    expect((await errorOf(() => api.clinical.grantConsent({ hospitalId: 'hos-nope' }))).code).toBe('VALIDATION');
    await asPatient('9841100004');
    expect((await errorOf(() => api.clinical.revokeConsent({ consentId: c1.id }))).code).toBe('FORBIDDEN');
    await loginAs('dr.shrestha');
    expect((await errorOf(() => api.clinical.grantConsent({ hospitalId: 'hos-ktm' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.clinical.myRecords())).code).toBe('FORBIDDEN');
  });
});
