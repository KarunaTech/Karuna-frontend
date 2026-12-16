import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../api/client';
import { loadDb } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';
import { visibleDepartmentIds } from './hospital';

const NEW_HOSPITAL = {
  code: 'BRT',
  name: 'Biratnagar Hospital',
  type: 'GENERAL' as const,
  address: { country: 'Nepal', state: 'Koshi Province', city: 'Biratnagar', street: 'Main Road, Ward 7' },
  phone: '021-123456',
  primaryContact: { name: 'Gita Rai', phone: '9852000001', email: 'gita@brt.test' },
  adminName: 'Gita Rai',
  adminEmail: 'brt.admin@brt.test',
};
const ADDR = { country: 'Nepal', state: 'Bagmati Province', city: 'Kathmandu', street: 'Ward 1' };

beforeEach(setupMock);

const hid = (code: string) => loadDb().hospitals.find((h) => h.code === code)!.id;
const did = (code: string, name: string) => loadDb().departments.find((d) => d.hospitalId === hid(code) && d.name === name)!.id;
const uidOf = (username: string) => loadDb().users.find((u) => u.email === `${username}@karuna.test`)!.id;
const membership = (username: string, code: string) => loadDb().memberships.find((m) => m.userId === uidOf(username) && m.hospitalId === hid(code))!;


/** Dr. Poudel (KTM) is linked to LTP General Medicine, submitted, and approved by the LTP client admin, who stays logged in. */
async function linkPoudelAtLtp(): Promise<void> {
  await loginAs('ltp.head.gm');
  await api.doctor.linkExisting({ departmentId: did('LTP', 'General Medicine') }, { doctorProfileId: 'dp-poudel' });
  await api.doctor.submit({ hospitalId: hid('LTP'), doctorProfileId: 'dp-poudel' });
  await loginAs('ltp.admin');
  await api.doctor.review({ hospitalId: hid('LTP'), doctorProfileId: 'dp-poudel' }, { decision: 'APPROVE' });
}

describe('hospital.create / list / get / updateSettings', () => {
  it('platform admin creates a hospital with default settings and a CLIENT_ADMIN user', async () => {
    await loginAs('platform');
    const r = await api.hospital.create({ ...NEW_HOSPITAL, code: 'BRT', name: 'Biratnagar Hospital' });
    expect(r.hospital).toMatchObject({ code: 'BRT', active: true, settings: { cancelBeforeHours: 4, refundPercent: 80, slotHoldMinutes: 5 } });
    expect(r.admin).toMatchObject({ hospitalId: r.hospital.id, email: 'brt.admin@brt.test', positions: ['CLIENT_ADMIN'], active: true });
    expect(r.initialPassword.length).toBeGreaterThanOrEqual(8);
    expect(JSON.stringify(r)).not.toContain('"password"');
    const m = loadDb().memberships.find((x) => x.userId === r.admin.id)!;
    expect(m).toMatchObject({ hospitalId: r.hospital.id, positions: ['CLIENT_ADMIN'] });
    expect(await api.hospital.list()).toHaveLength(4);
    expect(loadDb().auditLogs.some((a) => a.entity === 'Hospital' && a.entityId === r.hospital.id)).toBe(true);
  });

  it('rejects duplicate hospital codes and admin emails, and non-platform callers', async () => {
    await loginAs('platform');
    const body = { ...NEW_HOSPITAL, code: 'KTM' };
    expect((await errorOf(() => api.hospital.create(body))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.hospital.create({ ...body, code: 'NEW', adminEmail: 'KTM.admin@karuna.test' }))).code).toBe('VALIDATION');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.hospital.create({ ...body, code: 'NEW' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.hospital.list())).code).toBe('FORBIDDEN');
  });

  it('staff read only their own hospital', async () => {
    await loginAs('ktm.admin');
    expect((await api.hospital.get({ hospitalId: hid('KTM') })).code).toBe('KTM');
    expect((await errorOf(() => api.hospital.get({ hospitalId: hid('LTP') }))).code).toBe('TENANT_FORBIDDEN');
  });

  it('admin of hospital A reading hospital B departments gets TENANT_FORBIDDEN', async () => {
    await loginAs('ktm.admin');
    expect(await api.hospital.listDepartments({ hospitalId: hid('KTM') })).toHaveLength(4);
    expect((await errorOf(() => api.hospital.listDepartments({ hospitalId: hid('LTP') }))).code).toBe('TENANT_FORBIDDEN');
  });

  it('updates and validates settings', async () => {
    await loginAs('ktm.admin');
    const h = await api.hospital.updateSettings({ hospitalId: hid('KTM') }, { cancelBeforeHours: 6, refundPercent: 50 });
    expect(h.settings).toEqual({ cancelBeforeHours: 6, refundPercent: 50, slotHoldMinutes: 5 });
    expect((await errorOf(() => api.hospital.updateSettings({ hospitalId: hid('KTM') }, { cancelBeforeHours: -1, refundPercent: 101 }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.hospital.updateSettings({ hospitalId: hid('LTP') }, { cancelBeforeHours: 6, refundPercent: 50 }))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.head.cardio');
    expect((await errorOf(() => api.hospital.updateSettings({ hospitalId: hid('KTM') }, { cancelBeforeHours: 6, refundPercent: 50 }))).code).toBe('FORBIDDEN');
  });
});

describe('departments and department heads', () => {
  it('admin creates a department; duplicate names fail', async () => {
    await loginAs('ktm.admin');
    const d = await api.hospital.createDepartment({ hospitalId: hid('KTM') }, { name: 'Neurology' });
    expect(d).toMatchObject({ hospitalId: hid('KTM'), name: 'Neurology' });
    expect(d.headUserId).toBeUndefined();
    expect((await errorOf(() => api.hospital.createDepartment({ hospitalId: hid('KTM') }, { name: ' neurology ' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.hospital.createDepartment({ hospitalId: hid('KTM') }, { name: '' }))).code).toBe('VALIDATION');
  });

  it('appointHead grants DEPT_HEAD and takes it from the previous head', async () => {
    await loginAs('ktm.admin');
    const cardio = did('KTM', 'Cardiology');
    const peds = did('KTM', 'Pediatrics');
    // the pediatrics head also takes over cardiology: keeps DEPT_HEAD with both departments
    let d = await api.hospital.appointHead({ hospitalId: hid('KTM'), departmentId: cardio }, { userId: uidOf('ktm.head.peds') });
    expect(d.headUserId).toBe(uidOf('ktm.head.peds'));
    expect(membership('ktm.head.peds', 'KTM').headOfDepartmentIds.sort()).toEqual([cardio, peds].sort());
    // the old cardiology head heads nothing now and loses the position
    const old = membership('ktm.head.cardio', 'KTM');
    expect(old.headOfDepartmentIds).toEqual([]);
    expect(old.positions).not.toContain('DEPT_HEAD');
    // a receptionist becomes head of a new department and keeps the receptionist position
    const neuro = await api.hospital.createDepartment({ hospitalId: hid('KTM') }, { name: 'Neurology' });
    d = await api.hospital.appointHead({ hospitalId: hid('KTM'), departmentId: neuro.id }, { userId: uidOf('ktm.desk1') });
    expect(membership('ktm.desk1', 'KTM').positions.sort()).toEqual(['DEPT_HEAD', 'RECEPTIONIST']);
    // moving the head away from a department the first head still shares keeps the position
    await api.hospital.appointHead({ hospitalId: hid('KTM'), departmentId: peds }, { userId: uidOf('ktm.head.gm') });
    expect(membership('ktm.head.peds', 'KTM').positions).toContain('DEPT_HEAD');
    expect(membership('ktm.head.peds', 'KTM').headOfDepartmentIds).toEqual([cardio]);
    expect(loadDb().auditLogs.filter((a) => a.entity === 'Department' && a.action === 'APPOINT_HEAD').length).toBeGreaterThan(0);
  });

  it('rejects heads from another hospital, other hospitals departments and non-admins', async () => {
    await loginAs('ktm.admin');
    const cardio = did('KTM', 'Cardiology');
    expect((await errorOf(() => api.hospital.appointHead({ hospitalId: hid('KTM'), departmentId: cardio }, { userId: uidOf('ltp.admin') }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.hospital.appointHead({ hospitalId: hid('KTM'), departmentId: did('LTP', 'Dermatology') }, { userId: uidOf('ktm.desk1') }))).code).toBe('NOT_FOUND');
    await loginAs('ktm.head.cardio');
    expect((await errorOf(() => api.hospital.appointHead({ hospitalId: hid('KTM'), departmentId: cardio }, { userId: uidOf('ktm.desk1') }))).code).toBe('FORBIDDEN');
  });
});

describe('desks', () => {
  it('admin creates a desk without links and renames it, but cannot edit links', async () => {
    await loginAs('ktm.admin');
    const desk = await api.hospital.createDesk({ hospitalId: hid('KTM') }, { name: 'Emergency Desk' });
    expect(desk).toMatchObject({ name: 'Emergency Desk', departmentIds: [], hospitalId: hid('KTM') });
    const renamed = await api.hospital.updateDesk({ hospitalId: hid('KTM'), deskId: desk.id }, { name: 'ER Desk' });
    expect(renamed.name).toBe('ER Desk');
    expect((await errorOf(() => api.hospital.setDeskDepartments({ hospitalId: hid('KTM'), deskId: desk.id }, { departmentIds: [did('KTM', 'Cardiology')] }))).code).toBe('FORBIDDEN');
    expect(await api.hospital.listDesks({ hospitalId: hid('KTM') })).toHaveLength(3);
    expect((await errorOf(() => api.hospital.updateDesk({ hospitalId: hid('KTM'), deskId: 'desk-ltp-1' }, { name: 'x' }))).code).toBe('NOT_FOUND');
  });

  it('a head links and unlinks only their own department; other links stay', async () => {
    await loginAs('ktm.admin');
    const desk = await api.hospital.createDesk({ hospitalId: hid('KTM') }, { name: 'Emergency Desk' });
    const cardio = did('KTM', 'Cardiology');
    const peds = did('KTM', 'Pediatrics');
    await loginAs('ktm.head.cardio');
    const params = { hospitalId: hid('KTM'), deskId: desk.id };
    expect((await api.hospital.setDeskDepartments(params, { departmentIds: [cardio] })).departmentIds).toEqual([cardio]);
    // head of Cardiology cannot link a desk to Pediatrics
    expect((await errorOf(() => api.hospital.setDeskDepartments(params, { departmentIds: [cardio, peds] }))).code).toBe('FORBIDDEN');
    await loginAs('ktm.head.peds');
    expect((await api.hospital.setDeskDepartments(params, { departmentIds: [peds] })).departmentIds.sort()).toEqual([cardio, peds].sort());
    await loginAs('ktm.head.cardio');
    // removing own link leaves Pediatrics untouched
    expect((await api.hospital.setDeskDepartments(params, { departmentIds: [peds] })).departmentIds).toEqual([peds]);
    expect((await api.hospital.setDeskDepartments(params, { departmentIds: [] })).departmentIds).toEqual([peds]);
    expect(loadDb().auditLogs.some((a) => a.entity === 'ReceptionDesk' && a.entityId === desk.id && a.action === 'UPDATE')).toBe(true);
  });

  it('a head of another hospital cannot touch the desk', async () => {
    await loginAs('ltp.head.derma');
    expect((await errorOf(() => api.hospital.setDeskDepartments({ hospitalId: hid('KTM'), deskId: 'desk-ktm-1' }, { departmentIds: [] }))).code).toBe('TENANT_FORBIDDEN');
  });

  it('desk visibility is the union of the departments of the receptionist desks', async () => {
    await loginAs('pkr.admin');
    const h = hid('PKR');
    const d1 = await api.hospital.createDesk({ hospitalId: h }, { name: 'D1' });
    const d2 = await api.hospital.createDesk({ hospitalId: h }, { name: 'D2' });
    const gm = did('PKR', 'General Medicine');
    const ent = did('PKR', 'ENT');
    const peds = did('PKR', 'Pediatrics');
    await loginAs('pkr.head.gm');
    await api.hospital.setDeskDepartments({ hospitalId: h, deskId: d1.id }, { departmentIds: [gm] });
    await loginAs('pkr.head.ent');
    await api.hospital.setDeskDepartments({ hospitalId: h, deskId: d1.id }, { departmentIds: [gm, ent] });
    await loginAs('pkr.head.peds');
    await api.hospital.setDeskDepartments({ hospitalId: h, deskId: d2.id }, { departmentIds: [peds] });
    await loginAs('pkr.admin');
    const made = await api.hospital.createStaff({ hospitalId: h }, { name: 'Test Receptionist', email: 'pkr.test@mail.test', address: ADDR, password: 'secret123', positions: ['RECEPTIONIST'], deskIds: [d1.id, d2.id] });
    expect(made.created).toBe(true);
    const staff = made.staff;
    expect(staff.deskIds).toEqual([d1.id, d2.id]);
    expect(visibleDepartmentIds(loadDb(), staff.id, h).sort()).toEqual([gm, ent, peds].sort());
    const only2 = await api.hospital.assignDesks({ hospitalId: h, userId: staff.id }, { deskIds: [d2.id] });
    expect(only2.deskIds).toEqual([d2.id]);
    expect(visibleDepartmentIds(loadDb(), staff.id, h)).toEqual([peds]);
    expect(visibleDepartmentIds(loadDb(), staff.id, hid('KTM'))).toEqual([]);
  });
});

describe('staff', () => {
  it('creates, lists and updates staff; DEPT_HEAD can only come from appointHead', async () => {
    await loginAs('ktm.admin');
    const h = hid('KTM');
    const made = await api.hospital.createStaff({ hospitalId: h }, { name: 'New Pharmacist', email: 'ktm.pharma2@mail.test', address: ADDR, password: 'secret123', positions: ['PHARMACIST'], phone: '9800000000' });
    expect(made.created).toBe(true);
    const s = made.staff;
    expect(s).toMatchObject({ hospitalId: h, email: 'ktm.pharma2@mail.test', positions: ['PHARMACIST'], active: true, deskIds: [] });
    expect(JSON.stringify(s)).not.toContain('secret123');
    expect((await api.hospital.listStaff({ hospitalId: h })).some((x) => x.id === s.id)).toBe(true);
    expect((await api.hospital.updateStaff({ hospitalId: h, userId: s.id }, { name: 'Renamed', active: false })).active).toBe(false);
    expect((await errorOf(() => api.hospital.updateStaff({ hospitalId: h, userId: s.id }, { positions: ['PHARMACIST', 'DEPT_HEAD'] }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.hospital.createStaff({ hospitalId: h }, { name: 'X', email: 'x1@mail.test', address: ADDR, password: 'secret123', positions: ['DEPT_HEAD'] }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.hospital.createStaff({ hospitalId: h }, { name: 'X', email: 'ktm.admin@karuna.test', address: ADDR, password: 'secret123', positions: ['PHARMACIST'] }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.hospital.createStaff({ hospitalId: h }, { name: 'X', email: 'x2@mail.test', address: ADDR, password: 'secret123', positions: ['DOCTOR'] }))).code).toBe('VALIDATION');
    // a head keeps DEPT_HEAD when positions are edited
    const head = uidOf('ktm.head.cardio');
    const kept = await api.hospital.updateStaff({ hospitalId: h, userId: head }, { positions: ['RECEPTIONIST'] });
    expect(kept.positions.sort()).toEqual(['DEPT_HEAD', 'RECEPTIONIST']);
  });

  it('refuses a doctor login for a profile that is not approved or not assigned here', async () => {
    await loginAs('pkr.admin');
    const mk = (doctorProfileId: string, username = 'dr.x') =>
      api.hospital.createStaff({ hospitalId: hid('PKR') }, { name: 'X', email: `${username}@mail.test`, address: ADDR, password: 'secret123', positions: ['DOCTOR'], doctorProfileId });
    expect((await errorOf(() => mk('nope'))).code).toBe('VALIDATION');
    expect((await errorOf(() => mk('dp-khadka'))).code).toBe('VALIDATION'); // pending
    expect((await errorOf(() => mk('dp-shrestha'))).code).toBe('VALIDATION'); // approved, but only at KTM
    expect((await errorOf(() => mk('dp-neupane'))).code).toBe('VALIDATION'); // rejected
    expect(loadDb().users.some((u) => u.email === 'dr.x@karuna.test')).toBe(false);
  });

  it('attaches a membership to the existing doctor login and keeps its password', async () => {
    await linkPoudelAtLtp();
    const body = { name: 'Other Name', email: 'hijack@mail.test', address: ADDR, password: 'newpass99', positions: ['DOCTOR' as const], doctorProfileId: 'dp-poudel' };
    const result = await api.hospital.createStaff({ hospitalId: hid('LTP') }, body);
    expect(result.created).toBe(false); // attached, not created: the typed email and password were ignored
    const staff = result.staff;
    expect(staff).toMatchObject({ id: uidOf('dr.poudel'), hospitalId: hid('LTP'), email: 'dr.poudel@karuna.test', positions: ['DOCTOR'], doctorProfileId: 'dp-poudel' });
    const db = loadDb();
    expect(db.users.some((u) => u.email === 'hijack@mail.test')).toBe(false);
    expect(db.users.find((u) => u.id === uidOf('dr.poudel'))).toMatchObject({ password: 'demo123', name: 'Dr. Bikash Poudel' });
    expect((await errorOf(() => api.hospital.createStaff({ hospitalId: hid('LTP') }, body))).code).toBe('VALIDATION');
    const s = await loginAs('dr.poudel'); // the old password still works
    expect(s.memberships.map((m) => m.hospitalId).sort()).toEqual([hid('KTM'), hid('LTP')].sort());
    expect((await errorOf(() => loginAs('hijack@mail.test'))).code).toBe('UNAUTHENTICATED');
  });

  it('typing the real email of an existing doctor login still reports created=false', async () => {
    await linkPoudelAtLtp();
    const r = await api.hospital.createStaff({ hospitalId: hid('LTP') }, { name: 'Dr. Bikash Poudel', email: 'dr.poudel@karuna.test', address: ADDR, password: 'wrong-pass', positions: ['DOCTOR'], doctorProfileId: 'dp-poudel' });
    expect(r.created).toBe(false);
    expect(loadDb().users.find((u) => u.email === 'dr.poudel@karuna.test')).toMatchObject({ password: 'demo123' });
  });

  it('deactivating staff is per hospital', async () => {
    await loginAs('dr.adhikari');
    await loginAs('ktm.admin');
    const res = await api.hospital.updateStaff({ hospitalId: hid('KTM'), userId: uidOf('dr.adhikari') }, { active: false });
    expect(res.active).toBe(false);
    expect(membership('dr.adhikari', 'LTP').active).not.toBe(false);
    const s = await loginAs('dr.adhikari');
    expect(s.memberships.map((m) => m.hospitalId)).toEqual([hid('LTP')]);
    expect(s.activeHospitalId).toBe(hid('LTP'));
    expect((await api.doctor.listAssignments({ doctorProfileId: 'dp-adhikari' })).length).toBeGreaterThan(0);
    // reactivating brings the membership back
    await loginAs('ktm.admin');
    expect((await api.hospital.updateStaff({ hospitalId: hid('KTM'), userId: uidOf('dr.adhikari') }, { active: true })).active).toBe(true);
    expect((await loginAs('dr.adhikari')).memberships).toHaveLength(2);
  });

  it('deactivating the only membership blocks login and ends the session', async () => {
    const pharma = await loginAs('ktm.pharma');
    await loginAs('ktm.admin');
    await api.hospital.updateStaff({ hospitalId: hid('KTM'), userId: uidOf('ktm.pharma') }, { active: false });
    expect((await errorOf(() => loginAs('ktm.pharma'))).code).toBe('FORBIDDEN');
    const { setAuthToken } = await import('../../api/client');
    setAuthToken(pharma.token);
    expect((await errorOf(() => api.hospital.get({ hospitalId: hid('KTM') }))).code).toBe('UNAUTHENTICATED');
    // the platform admin has no memberships and is unaffected
    expect((await loginAs('platform')).user.globalPositions).toContain('PLATFORM_ADMIN');
  });

  it('staff of another hospital are out of reach', async () => {
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.hospital.listStaff({ hospitalId: hid('LTP') }))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.hospital.updateStaff({ hospitalId: hid('KTM'), userId: uidOf('ltp.admin') }, { name: 'x' }))).code).toBe('NOT_FOUND');
    expect((await errorOf(() => api.hospital.assignDesks({ hospitalId: hid('KTM'), userId: uidOf('ktm.desk1') }, { deskIds: ['desk-ltp-1'] }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.hospital.assignDesks({ hospitalId: hid('KTM'), userId: uidOf('ktm.pharma') }, { deskIds: ['desk-ktm-1'] }))).code).toBe('VALIDATION');
  });
});

describe('addresses, contacts and email', () => {
  it('a new hospital needs a full address, a primary contact and a client admin email; the secondary contact is optional', async () => {
    await loginAs('platform');
    const fields = async (body: object) => (await errorOf(() => api.hospital.create(body as typeof NEW_HOSPITAL))).fieldErrors ?? {};
    const missing = await fields({ ...NEW_HOSPITAL, address: { country: 'Nepal', state: '', city: ' ', street: '' }, primaryContact: { name: '', phone: '12', email: 'nope' }, adminEmail: '' });
    expect(Object.keys(missing).sort()).toEqual(['address.city', 'address.state', 'address.street', 'adminEmail', 'primaryContact.email', 'primaryContact.name', 'primaryContact.phone']);
    // a half-filled secondary contact is checked; a blank one is dropped
    expect(Object.keys(await fields({ ...NEW_HOSPITAL, secondaryContact: { name: 'Hari', phone: '', email: '' } })).sort()).toEqual(['secondaryContact.email', 'secondaryContact.phone']);
    expect(Object.keys(await fields({ ...NEW_HOSPITAL, adminEmail: 'ktm.admin@karuna.test' }))).toEqual(['adminEmail']); // already used
    const r = await api.hospital.create({ ...NEW_HOSPITAL, secondaryContact: { name: '', phone: '', email: '' } });
    expect(r.hospital.address).toEqual(NEW_HOSPITAL.address);
    expect(r.hospital.primaryContact).toEqual(NEW_HOSPITAL.primaryContact);
    expect(r.hospital.secondaryContact).toBeUndefined();
    expect(r.admin.email).toBe('brt.admin@brt.test');
    const both = await api.hospital.create({ ...NEW_HOSPITAL, code: 'DHN', adminEmail: 'dhn.admin@dhn.test', secondaryContact: { name: 'Hari Rai', phone: '9852000002', email: 'HARI@dhn.test' } });
    expect(both.hospital.secondaryContact).toEqual({ name: 'Hari Rai', phone: '9852000002', email: 'hari@dhn.test' });
  });

  it('seeded hospitals have full addresses and two contacts; staff have emails', async () => {
    await loginAs('ktm.admin');
    const h = await api.hospital.get({ hospitalId: hid('KTM') });
    expect(h.address).toMatchObject({ country: 'Nepal', state: 'Bagmati Province', city: 'Kathmandu' });
    expect(h.primaryContact.email).toBe('ktm.admin@karuna.test');
    expect(h.secondaryContact?.name).toBeTruthy();
    expect((await api.hospital.listStaff({ hospitalId: hid('KTM') })).every((s) => s.email.includes('@'))).toBe(true);
  });

  it('a staff login needs a valid, unused email and a full address; both can be edited later', async () => {
    await loginAs('ktm.admin');
    const h = hid('KTM');
    const base = { name: 'New Desk', password: 'secret123', positions: ['RECEPTIONIST' as const], email: 'new.desk@mail.test', address: ADDR };
    const fields = async (body: object) => (await errorOf(() => api.hospital.createStaff({ hospitalId: h }, body as typeof base))).fieldErrors ?? {};
    expect(Object.keys(await fields({ ...base, email: '' }))).toEqual(['email']);
    expect(Object.keys(await fields({ ...base, email: 'not-an-email' }))).toEqual(['email']);
    expect(Object.keys(await fields({ ...base, email: 'KTM.Desk1@karuna.test' }))).toEqual(['email']); // used, case-insensitive
    expect(Object.keys(await fields({ ...base, address: { ...ADDR, city: '' } }))).toEqual(['address.city']);
    const made = (await api.hospital.createStaff({ hospitalId: h }, base)).staff;
    expect(made).toMatchObject({ email: 'new.desk@mail.test', address: ADDR });
    const edited = await api.hospital.updateStaff({ hospitalId: h, userId: made.id }, { email: 'desk.new@mail.test', phone: '9800000001', address: { ...ADDR, street: 'Ward 9' } });
    expect(edited).toMatchObject({ email: 'desk.new@mail.test', phone: '9800000001', address: { street: 'Ward 9' } });
    expect((await errorOf(() => api.hospital.updateStaff({ hospitalId: h, userId: made.id }, { email: 'ktm.admin@karuna.test' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.hospital.updateStaff({ hospitalId: h, userId: made.id }, { address: { ...ADDR, country: '' } }))).code).toBe('VALIDATION');
    expect((await api.hospital.updateStaff({ hospitalId: h, userId: made.id }, { phone: '' })).phone).toBeUndefined();
  });

  it('a patient address is optional, but when given every part is required', async () => {
    await loginAs('ktm.desk1');
    const h = hid('KTM');
    const plain = await api.patients.create({ hospitalId: h }, { name: 'No Address', phone: '9800000101' });
    expect(plain.address).toBeUndefined();
    const half = await errorOf(() => api.patients.create({ hospitalId: h }, { name: 'Half Address', phone: '9800000102', address: { ...ADDR, street: '' } }));
    expect(Object.keys(half.fieldErrors ?? {})).toEqual(['address.street']);
    const full = await api.patients.create({ hospitalId: h }, { name: 'Full Address', phone: '9800000103', address: ADDR });
    expect(full.address).toEqual(ADDR);
  });
});

describe('hospital type and platform edits', () => {
  it('a new hospital needs a known type', async () => {
    await loginAs('platform');
    const e = await errorOf(() => api.hospital.create({ ...NEW_HOSPITAL, type: 'CASINO' as never }));
    expect(Object.keys(e.fieldErrors ?? {})).toEqual(['type']);
    expect((await api.hospital.create({ ...NEW_HOSPITAL, type: 'NURSING_HOME' })).hospital.type).toBe('NURSING_HOME');
  });

  it('the platform admin edits name, type, address, contacts and active; the code stays; others are refused', async () => {
    await loginAs('platform');
    const h = await api.hospital.get({ hospitalId: hid('KTM') });
    const body = {
      name: 'Bagmati Valley Teaching Hospital',
      type: 'SUPER_SPECIALTY' as const,
      address: { ...h.address, street: 'Ring Road, Ward 4' },
      phone: '01-4400000',
      primaryContact: { name: 'New Person', phone: '9800000009', email: 'new.person@ktm.test' },
      active: false,
    };
    const u = await api.hospital.update({ hospitalId: h.id }, body);
    expect(u).toMatchObject({ code: 'KTM', name: body.name, type: 'SUPER_SPECIALTY', phone: '01-4400000', active: false, address: { street: 'Ring Road, Ward 4' } });
    expect(u.secondaryContact).toBeUndefined(); // omitted = removed
    expect((await errorOf(() => api.hospital.update({ hospitalId: h.id }, { ...body, address: { ...body.address, state: '' } }))).fieldErrors).toHaveProperty(['address.state']);
    expect((await errorOf(() => api.hospital.update({ hospitalId: 'hos-nope' }, body))).code).toBe('NOT_FOUND');
    expect(loadDb().auditLogs.some((a) => a.entity === 'Hospital' && a.action === 'UPDATE' && a.entityId === h.id)).toBe(true);
    await loginAs('ltp.admin');
    expect((await errorOf(() => api.hospital.update({ hospitalId: hid('LTP') }, body))).code).toBe('FORBIDDEN');
  });
});
