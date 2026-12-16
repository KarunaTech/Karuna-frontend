import { beforeEach, describe, expect, it } from 'vitest';
import { api, setAuthToken } from '../../api/client';
import { NEW_PATIENT_NAME } from '../../dto';
import { saveDb } from '../db';
import { errorOf, loadDb, loginAs, setupMock } from '../testing';

beforeEach(() => setupMock());

describe('patients', () => {
  it('a receptionist finds patients by phone prefix and by name', async () => {
    await loginAs('ktm.desk1');
    const byPhone = await api.patients.search({ hospitalId: 'hos-ktm' }, { phone: '98411' });
    expect(byPhone.items.length).toBeGreaterThan(0);
    expect(byPhone.items.every((p) => p.phone.startsWith('98411'))).toBe(true);
    const first = byPhone.items[0];
    const byName = await api.patients.search({ hospitalId: 'hos-ktm' }, { q: first.name.slice(0, 4).toUpperCase() });
    expect(byName.items.map((p) => p.id)).toContain(first.id);
    expect((await api.patients.get({ hospitalId: 'hos-ktm', patientId: first.id })).phone).toBe(first.phone);
  });

  it('search needs a phone or a name', async () => {
    await loginAs('ktm.desk1');
    expect((await errorOf(() => api.patients.search({ hospitalId: 'hos-ktm' }, {}))).code).toBe('VALIDATION');
  });

  it('create registers a patient who can log in and be booked, and rejects a taken phone', async () => {
    await loginAs('ktm.desk1');
    const p = await api.patients.create({ hospitalId: 'hos-ktm' }, { name: ' Walk In ', phone: '9800000001', gender: 'FEMALE' });
    expect(p).toMatchObject({ name: 'Walk In', phone: '9800000001', gender: 'FEMALE' });
    expect(loadDb().patients.some((x) => x.id === p.id)).toBe(true);
    expect(loadDb().users.some((u) => u.id === p.id && u.kind === 'PATIENT')).toBe(true);
    const dup = await errorOf(() => api.patients.create({ hospitalId: 'hos-ktm' }, { name: 'Other', phone: '9800000001' }));
    expect(dup).toMatchObject({ code: 'VALIDATION' });
    const bad = await errorOf(() => api.patients.create({ hospitalId: 'hos-ktm' }, { name: '', phone: '12' }));
    expect(bad.code).toBe('VALIDATION');
  });

  it('is closed to other hospitals and to positions that do not work at a desk', async () => {
    await loginAs('ktm.desk1');
    expect((await errorOf(() => api.patients.search({ hospitalId: 'hos-pkr' }, { q: 'a' }))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.patients.create({ hospitalId: 'hos-pkr' }, { name: 'X', phone: '9800000002' }))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.patients.search({ hospitalId: 'hos-ktm' }, { q: 'a' }))).code).toBe('FORBIDDEN');
    await loginAs('ktm.pharma');
    expect((await errorOf(() => api.patients.create({ hospitalId: 'hos-ktm' }, { name: 'X', phone: '9800000003' }))).code).toBe('FORBIDDEN');
  });

  it('get of an unknown patient is NOT_FOUND', async () => {
    await loginAs('ktm.desk1');
    expect((await errorOf(() => api.patients.get({ hospitalId: 'hos-ktm', patientId: 'nope' }))).code).toBe('NOT_FOUND');
  });
});

describe('patient privacy', () => {
  async function seenOnlyAtPkr() {
    await loginAs('pkr.desk1');
    const p = await api.patients.create({ hospitalId: 'hos-pkr' }, { name: 'Zebulon Quill', phone: '9800000077' });
    const db = loadDb();
    const appt = { ...db.appointments[0], id: 'appt-x', hospitalId: 'hos-pkr', patientId: p.id };
    db.appointments.push(appt);
    saveDb(db);
    return p;
  }

  it('a name search lists only patients seen at the asking hospital; the exact phone finds anyone', async () => {
    const p = await seenOnlyAtPkr();
    await loginAs('ktm.desk1');
    expect((await api.patients.search({ hospitalId: 'hos-ktm' }, { q: 'zebulon' })).items).toHaveLength(0);
    expect((await api.patients.search({ hospitalId: 'hos-ktm' }, { phone: '98000' })).items).toHaveLength(0);
    expect((await api.patients.search({ hospitalId: 'hos-ktm' }, { phone: '9800000077' })).items.map((x) => x.id)).toEqual([p.id]);
    await loginAs('pkr.desk1');
    expect((await api.patients.search({ hospitalId: 'hos-pkr' }, { q: 'zebulon' })).items.map((x) => x.id)).toEqual([p.id]);
  });

  it('get returns only patients known at the asking hospital; one seen only elsewhere is NOT_FOUND', async () => {
    const p = await seenOnlyAtPkr();
    await loginAs('ktm.desk1');
    expect((await errorOf(() => api.patients.get({ hospitalId: 'hos-ktm', patientId: p.id }))).code).toBe('NOT_FOUND');
    await loginAs('pkr.desk1');
    expect((await api.patients.get({ hospitalId: 'hos-pkr', patientId: p.id })).id).toBe(p.id);
  });

  it('a patient whose only link is a pharmacy sale is known at that hospital', async () => {
    await loginAs('pkr.desk1');
    const p = await api.patients.create({ hospitalId: 'hos-pkr' }, { name: 'Counter Only', phone: '9800000088' });
    await loginAs('ktm.pharma');
    expect((await errorOf(() => api.patients.get({ hospitalId: 'hos-ktm', patientId: p.id }))).code).toBe('NOT_FOUND');
    const med = (await api.pharmacy.listMedicines({ hospitalId: 'hos-ktm' })).find((m) => !m.prescriptionRequired)!;
    await api.pharmacy.dispenseOverCounter({ hospitalId: 'hos-ktm' }, { patientId: p.id, lines: [{ medicineId: med.id, qty: 1 }] });
    expect((await api.patients.get({ hospitalId: 'hos-ktm', patientId: p.id })).id).toBe(p.id);
  });

  it('too short queries are VALIDATION', async () => {
    await loginAs('ktm.desk1');
    expect((await errorOf(() => api.patients.search({ hospitalId: 'hos-ktm' }, { q: 'a' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.patients.search({ hospitalId: 'hos-ktm' }, { phone: '9' }))).code).toBe('VALIDATION');
  });

  it('search and get write audit rows with the hospital', async () => {
    await loginAs('ktm.desk1');
    await api.patients.search({ hospitalId: 'hos-ktm' }, { phone: '9841100001' });
    await api.patients.get({ hospitalId: 'hos-ktm', patientId: 'pt-1' });
    const rows = loadDb().auditLogs.filter((a) => a.entity === 'Patient' && a.hospitalId === 'hos-ktm');
    expect(rows.some((a) => a.action === 'SEARCH')).toBe(true);
    expect(rows.some((a) => a.action === 'READ' && a.entityId === 'pt-1')).toBe(true);
  });

  it('updateMe also renames the patient on their appointments and medicine orders', async () => {
    const s = await api.auth.patientVerifyOtp({ phone: '9841100001', otp: '123456' });
    setAuthToken(s.token);
    await api.patients.updateMe({ name: 'Ramesh K. Koirala' });
    expect(loadDb().appointments.filter((a) => a.patientId === 'pt-1').every((a) => a.patientName === 'Ramesh K. Koirala')).toBe(true);
    expect(loadDb().medicineOrders.filter((o) => o.patientId === 'pt-1').every((o) => o.patientName === 'Ramesh K. Koirala')).toBe(true);
    expect((await api.auth.me()).user.name).toBe('Ramesh K. Koirala');
  });

  it('a patient created by the first OTP login has the placeholder name until updateMe', async () => {
    const s = await api.auth.patientVerifyOtp({ phone: '9800000777', otp: '123456' });
    setAuthToken(s.token);
    expect((await api.patients.me()).name).toBe(NEW_PATIENT_NAME);
    expect((await api.patients.updateMe({ name: 'Real Name', gender: 'FEMALE' })).name).toBe('Real Name');
    expect((await api.patients.me()).name).toBe('Real Name');
  });
});
