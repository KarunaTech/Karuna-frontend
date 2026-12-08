import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../api/client';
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

  it('is closed to other hospitals and to roles that do not work at a desk', async () => {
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
