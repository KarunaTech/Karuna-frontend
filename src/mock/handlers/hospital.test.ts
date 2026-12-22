import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../api/client';
import type { BillingFrequency, OrganizationContactRequest } from '../../dto';
import { loadDb, mockNow } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';
import { visibleDepartmentIds } from './hospital';
import { GENERIC_ADDRESS } from '../../lib/orgRules';
import { subscriptionEnd } from '../../lib/subscription';
import { nptToday } from '../../lib/time';

const NEW_HOSPITAL = {
  code: 'BRT',
  name: 'Biratnagar Hospital',
  type: 'GENERAL' as const,
  legalName: 'Biratnagar Hospital Pvt. Ltd.',
  ownershipType: 'PRIVATE' as const,
  registrations: { companyRegistration: '55102/066/067', panNumber: '602345118', healthInstitutionLicense: 'KOSHI-HOS-2066-0031', licensingAuthority: 'Provincial Ministry of Health' } as Record<string, string>,
  address: { country: 'Nepal', state: 'Koshi Province', district: 'Morang', city: 'Biratnagar', street: 'Main Road, Ward 7' },
  phone: '021-123456',
  timeZone: 'Asia/Kathmandu',
  primaryContact: { firstName: 'Gita', lastName: 'Rai', designation: 'Hospital director', email: 'gita@brt.test', mobile: '9852000001' } as OrganizationContactRequest,
  adminName: 'Gita Rai',
  adminEmail: 'brt.admin@brt.test',
  subscription: { planId: 'plan-standard', months: 12, billingFrequency: 'QUARTERLY' as BillingFrequency },
};
const ADDR = { country: 'Nepal', state: 'Bagmati Province', district: 'Kathmandu', city: 'Kathmandu', street: 'Ward 1' };

beforeEach(setupMock);

const hid = (code: string) => loadDb().hospitals.find((h) => h.code === code)!.id;
const did = (code: string, name: string) => loadDb().departments.find((d) => d.hospitalId === hid(code) && d.name === name)!.id;
const uidOf = (username: string) => loadDb().users.find((u) => u.email === `${username}@karuna.test`)!.id;
const membership = (username: string, code: string) => loadDb().memberships.find((m) => m.userId === uidOf(username) && m.hospitalId === hid(code))!;


/** The LTP client admin links Dr. Poudel (KTM) to LTP General Medicine (approved there at once) and stays logged in. */
async function linkPoudelAtLtp(): Promise<void> {
  await loginAs('ltp.admin');
  await api.doctor.linkExisting({ departmentId: did('LTP', 'General Medicine') }, { doctorProfileId: 'dp-poudel' });
}

describe('hospital.create / list / get / updateSettings', () => {
  it('platform admin creates a hospital with default settings and a CLIENT_ADMIN user', async () => {
    await loginAs('platform');
    const r = await api.hospital.create({ ...NEW_HOSPITAL, code: 'BRT', name: 'Biratnagar Hospital' });
    expect(r.hospital).toMatchObject({ code: 'BRT', active: false, settings: { cancelBeforeHours: 4, refundPercent: 80, slotHoldMinutes: 5 } });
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
  it('the client admin creates, renames and links a desk; heads and other hospitals cannot link', async () => {
    await loginAs('ktm.admin');
    const desk = await api.hospital.createDesk({ hospitalId: hid('KTM') }, { name: 'Emergency Desk' });
    expect(desk).toMatchObject({ name: 'Emergency Desk', departmentIds: [], hospitalId: hid('KTM') });
    expect((await api.hospital.updateDesk({ hospitalId: hid('KTM'), deskId: desk.id }, { name: 'ER Desk' })).name).toBe('ER Desk');
    const cardio = did('KTM', 'Cardiology');
    const peds = did('KTM', 'Pediatrics');
    const params = { hospitalId: hid('KTM'), deskId: desk.id };
    expect((await api.hospital.setDeskDepartments(params, { departmentIds: [cardio, peds, cardio] })).departmentIds).toEqual([cardio, peds]);
    expect((await api.hospital.setDeskDepartments(params, { departmentIds: [peds] })).departmentIds).toEqual([peds]);
    expect((await errorOf(() => api.hospital.setDeskDepartments(params, { departmentIds: [did('LTP', 'Dermatology')] }))).code).toBe('VALIDATION');
    expect(loadDb().auditLogs.some((a) => a.entity === 'ReceptionDesk' && a.entityId === desk.id && a.action === 'UPDATE')).toBe(true);
    expect((await errorOf(() => api.hospital.updateDesk({ hospitalId: hid('KTM'), deskId: 'desk-ltp-1' }, { name: 'x' }))).code).toBe('NOT_FOUND');
    await loginAs('ktm.head.cardio');
    expect((await errorOf(() => api.hospital.setDeskDepartments(params, { departmentIds: [cardio] }))).code).toBe('FORBIDDEN');
    await loginAs('ltp.admin');
    expect((await errorOf(() => api.hospital.setDeskDepartments(params, { departmentIds: [] }))).code).toBe('TENANT_FORBIDDEN');
  });

  it('desk visibility is the union of the departments of the receptionist desks', async () => {
    await loginAs('pkr.admin');
    const h = hid('PKR');
    const d1 = await api.hospital.createDesk({ hospitalId: h }, { name: 'D1' });
    const d2 = await api.hospital.createDesk({ hospitalId: h }, { name: 'D2' });
    const gm = did('PKR', 'General Medicine');
    const ent = did('PKR', 'ENT');
    const peds = did('PKR', 'Pediatrics');
    await api.hospital.setDeskDepartments({ hospitalId: h, deskId: d1.id }, { departmentIds: [gm, ent] });
    await api.hospital.setDeskDepartments({ hospitalId: h, deskId: d2.id }, { departmentIds: [peds] });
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

describe('organization profile', () => {
  const US = { country: 'USA', state: 'Illinois', city: 'Springfield', street: '1 Main St', postalCode: '62701' };
  const KENYA = { country: 'Kenya', state: '', city: 'Nairobi', street: 'Ngong Road' };
  // The platform admin creates the hospital without registrations; the client admin's save then names the required ones.
  let n = 0;
  const keys = async (body: object) => {
    n += 1;
    const { hospital } = await api.hospital.create({ ...(body as typeof NEW_HOSPITAL), code: `RG${n}`, adminEmail: `rg${n}@rg.test` });
    // none required: the save succeeds
    return api.hospital.updateRegistrations({ hospitalId: hospital.id }, { registrations: {} })
      .then(() => [], (e: { fieldErrors?: Record<string, string> }) => Object.keys(e.fieldErrors ?? {}).sort());
  };

  it('stores the legal name, ownership and the country registration values with the display name', async () => {
    await loginAs('platform');
    const r = await api.hospital.create({ ...NEW_HOSPITAL, website: 'www.brt.example.com', yearEstablished: 2009 });
    expect(r.hospital).toMatchObject({ name: 'Biratnagar Hospital', legalName: 'Biratnagar Hospital Pvt. Ltd.', ownershipType: 'PRIVATE', registrations: NEW_HOSPITAL.registrations, website: 'www.brt.example.com', yearEstablished: 2009 });
  });

  it('requires legal name, display name, type and ownership, and checks website and year', async () => {
    await loginAs('platform');
    const e = await errorOf(() => api.hospital.create({ ...NEW_HOSPITAL, legalName: ' ', name: '', type: 'MALL' as never, ownershipType: 'OTHER', website: 'not a site', yearEstablished: 3000 }));
    expect(Object.keys(e.fieldErrors ?? {}).sort()).toEqual(['legalName', 'name', 'ownershipOther', 'type', 'website', 'yearEstablished']);
  });

  it('Nepal: company registration, PAN and health institution license, less for government and individuals', async () => {
    await loginAs('platform');
    const bare = { ...NEW_HOSPITAL, registrations: {} };
    expect(await keys(bare)).toEqual(['registrations.companyRegistration', 'registrations.healthInstitutionLicense', 'registrations.licensingAuthority', 'registrations.panNumber']);
    expect(await keys({ ...bare, ownershipType: 'GOVERNMENT' })).toEqual(['registrations.healthInstitutionLicense', 'registrations.licensingAuthority']);
    expect(await keys({ ...bare, ownershipType: 'INDIVIDUAL' })).toEqual(['registrations.healthInstitutionLicense', 'registrations.licensingAuthority', 'registrations.panNumber']);
    // format and choices are checked on the platform admin's form too
    const wrong = (await errorOf(() => api.hospital.create({ ...NEW_HOSPITAL, registrations: { ...NEW_HOSPITAL.registrations, panNumber: '12', licensingAuthority: 'Mayor' } }))).fieldErrors;
    expect(wrong?.['registrations.panNumber']).toContain('301456782');
    expect(wrong?.['registrations.licensingAuthority']).toBeTruthy();
  });

  it('the platform admin may leave registrations out; the client admin enters them in Settings', async () => {
    await loginAs('platform');
    const { registrations: _r, website: _w, ...noRegs } = { ...NEW_HOSPITAL, website: undefined };
    const { hospital } = await api.hospital.create(noRegs);
    expect(hospital.registrations).toEqual({});
    const id = { hospitalId: hospital.id };
    expect(Object.keys((await errorOf(() => api.hospital.updateRegistrations(id, { registrations: { panNumber: '12' }, website: 'nope' }))).fieldErrors ?? {}).sort()).toEqual([
      'registrations.companyRegistration', 'registrations.healthInstitutionLicense', 'registrations.licensingAuthority', 'registrations.panNumber', 'website',
    ]);
    const saved = await api.hospital.updateRegistrations(id, { registrations: NEW_HOSPITAL.registrations, website: 'www.brt.example.com', yearEstablished: 2009 });
    expect(saved).toMatchObject({ registrations: NEW_HOSPITAL.registrations, website: 'www.brt.example.com', yearEstablished: 2009 });
    // the platform admin's later edit (without registrations) keeps them
    await loginAs('platform');
    const { id: _id, code: _c, primaryContact, secondaryContact, subscription: _s, registrations: _x, website: _y, yearEstablished: _z, ...rest } = saved;
    expect(await api.hospital.update(id, { ...rest, primaryContact })).toMatchObject({ registrations: NEW_HOSPITAL.registrations, website: 'www.brt.example.com', yearEstablished: 2009 });
    expect(secondaryContact).toBeUndefined();
    // a client admin saves their own hospital's details, not another's
    await loginAs('ktm.admin');
    const ktm = await api.hospital.get({ hospitalId: hid('KTM') });
    expect((await api.hospital.updateRegistrations({ hospitalId: ktm.id }, { registrations: ktm.registrations ?? {}, yearEstablished: 1998 })).yearEstablished).toBe(1998);
    expect((await errorOf(() => api.hospital.updateRegistrations(id, { registrations: {} }))).code).toContain('FORBIDDEN');
  });

  it('United States: entity ID, EIN and state facility license; a private practice needs no facility license', async () => {
    await loginAs('platform');
    const us = { ...NEW_HOSPITAL, address: US, registrations: {} };
    expect(await keys(us)).toEqual(['registrations.ein', 'registrations.stateEntityId', 'registrations.stateFacilityLicense']);
    expect(await keys({ ...us, type: 'PRIVATE_PRACTICE' })).toEqual(['registrations.ein', 'registrations.stateEntityId']);
    // an individual private practice: nothing required; Nepal's fields are not kept in the US
    expect(await keys({ ...us, ownershipType: 'INDIVIDUAL', type: 'PRIVATE_PRACTICE' })).toEqual([]);
    const ok = await api.hospital.create({ ...us, ownershipType: 'INDIVIDUAL', type: 'PRIVATE_PRACTICE', registrations: { panNumber: '602345118', ein: '12-3456789' } });
    expect(ok.hospital.registrations).toEqual({ ein: '12-3456789' });
  });

  it('a country without its own rules: nothing required, state optional', async () => {
    await loginAs('platform');
    // no dialing code is configured for other countries, so it is entered
    const ok = await api.hospital.create({ ...NEW_HOSPITAL, address: KENYA, registrations: { taxId: 'p051234567x' }, primaryContact: { ...NEW_HOSPITAL.primaryContact, dialCode: '+254' } });
    expect(ok.hospital).toMatchObject({ address: { country: 'Kenya', state: '' }, registrations: { taxId: 'P051234567X' } });
  });
});

describe('countries (registration rules)', () => {
  const KENYA = { country: 'Kenya', state: '', city: 'Nairobi', street: 'Ngong Road' };
  const kenya = {
    name: 'Kenya', aliases: ['Republic of Kenya'], address: { ...GENERIC_ADDRESS }, timeZones: ['Africa/Nairobi'], dialCode: '+254', defaultLanguage: 'en' as const,
    registrationFields: [
      { key: 'kraPin', label: 'KRA PIN', category: 'TAX' as const, requirement: 'REQUIRED' as const, exemptOwnership: ['GOVERNMENT' as const], pattern: '^[A-Z]\\d{9}[A-Z]$', example: 'P051234567X' },
      { key: 'kmpdcLicense', label: 'KMPDC facility license', category: 'HEALTHCARE_LICENSE' as const, requirement: 'OPTIONAL' as const },
    ],
  };

  it('anyone can read them; only the platform admin changes them', async () => {
    const list = await api.countries.list();
    expect(list.map((c) => c.code)).toEqual(['IN', 'NP', 'US', 'DEFAULT']);
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.countries.save({ code: 'KE' }, kenya))).code).toBe('FORBIDDEN');
  });

  it('a new country brings its own required fields to hospitals there', async () => {
    await loginAs('platform');
    const saved = await api.countries.save({ code: 'ke' }, kenya);
    expect(saved).toMatchObject({ code: 'KE', name: 'Kenya', registrationFields: [{ key: 'kraPin', exemptOwnership: ['GOVERNMENT'] }, { key: 'kmpdcLicense' }] });
    const { hospital } = await api.hospital.create({ ...NEW_HOSPITAL, address: { ...KENYA, country: 'republic of kenya' }, registrations: {} });
    const e = await errorOf(() => api.hospital.updateRegistrations({ hospitalId: hospital.id }, { registrations: {} }));
    expect(Object.keys(e.fieldErrors ?? {})).toEqual(['registrations.kraPin']);
    const gov = await api.hospital.create({ ...NEW_HOSPITAL, code: 'KEG', adminEmail: 'keg@ke.test', ownershipType: 'GOVERNMENT', address: KENYA, registrations: {} });
    await expect(api.hospital.updateRegistrations({ hospitalId: gov.hospital.id }, { registrations: {} })).resolves.toBeTruthy();
    expect(loadDb().auditLogs.some((a) => a.entity === 'CountryConfig' && a.entityId === 'KE')).toBe(true);
    // removed: Kenya falls back to the general rules
    await api.countries.remove({ code: 'KE' });
    await expect(api.hospital.create({ ...NEW_HOSPITAL, code: 'KE2', adminEmail: 'ke2@ke.test', address: KENYA, registrations: {}, primaryContact: { ...NEW_HOSPITAL.primaryContact, dialCode: '+254' } })).resolves.toBeTruthy();
  });

  it('checks codes, names, keys, formats and examples', async () => {
    await loginAs('platform');
    const field = kenya.registrationFields[0];
    const e = await errorOf(() => api.countries.save({ code: 'KEN' }, {
      name: 'USA', aliases: [], dialCode: '254', defaultLanguage: 'en',
      address: { ...GENERIC_ADDRESS, state: 'SOMETIMES' as never, postalCodePattern: '^\\d{5}$', postalCodeExample: 'ABC' }, timeZones: ['Africa/Nairobi', 'Mars/Base'],
      registrationFields: [field, { ...field, label: '', pattern: '([', example: '' }, { ...field, key: 'x1', example: 'nope' }],
    }));
    expect(Object.keys(e.fieldErrors ?? {}).sort()).toEqual([
      'address.postalCodeExample', 'address.state', 'code', 'dialCode', 'name',
      'registrationFields.1.key', 'registrationFields.1.label', 'registrationFields.1.pattern', 'registrationFields.2.example', 'timeZones',
    ]);
    expect((await errorOf(() => api.countries.remove({ code: 'DEFAULT' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.countries.remove({ code: 'ZZ' }))).code).toBe('NOT_FOUND');
  });

  it('the general rules can be made stricter, and then apply to every unlisted country', async () => {
    await loginAs('platform');
    const def = (await api.countries.list()).find((c) => c.code === 'DEFAULT')!;
    await api.countries.save({ code: 'DEFAULT' }, { ...def, address: { ...def.address, state: 'REQUIRED' }, registrationFields: def.registrationFields.map((f) => (f.key === 'taxId' ? { ...f, requirement: 'REQUIRED' as const } : f)) });
    const kenyan = { ...NEW_HOSPITAL, address: KENYA, registrations: {}, primaryContact: { ...NEW_HOSPITAL.primaryContact, dialCode: '+254' } };
    expect(Object.keys((await errorOf(() => api.hospital.create(kenyan))).fieldErrors ?? {})).toEqual(['address.state']);
    const { hospital } = await api.hospital.create({ ...kenyan, address: { ...KENYA, state: 'Nairobi County' } });
    expect(Object.keys((await errorOf(() => api.hospital.updateRegistrations({ hospitalId: hospital.id }, { registrations: {} }))).fieldErrors ?? {})).toEqual(['registrations.taxId']);
  });
});

describe('addresses, contacts and email', () => {
  it('a new hospital needs a full address, a primary contact and a client admin email; the secondary contact is optional', async () => {
    await loginAs('platform');
    const fields = async (body: object) => (await errorOf(() => api.hospital.create(body as typeof NEW_HOSPITAL))).fieldErrors ?? {};
    const missing = await fields({ ...NEW_HOSPITAL, address: { country: 'Nepal', state: '', city: ' ', street: '' }, primaryContact: { firstName: '', lastName: ' ', designation: '', email: 'nope', dialCode: '977', mobile: '12a' }, adminEmail: '' });
    expect(Object.keys(missing).sort()).toEqual([
      'address.city', 'address.district', 'address.state', 'address.street', 'adminEmail', 'primaryContact.designation', 'primaryContact.dialCode',
      'primaryContact.email', 'primaryContact.firstName', 'primaryContact.lastName', 'primaryContact.mobile',
    ]);
    // a half-filled secondary contact is checked; a blank one is dropped
    expect(Object.keys(await fields({ ...NEW_HOSPITAL, secondaryContact: { firstName: 'Hari' } })).sort()).toEqual([
      'secondaryContact.designation', 'secondaryContact.email', 'secondaryContact.lastName', 'secondaryContact.mobile',
    ]);
    expect(Object.keys(await fields({ ...NEW_HOSPITAL, adminEmail: 'ktm.admin@karuna.test' }))).toEqual(['adminEmail']); // already used
    const r = await api.hospital.create({ ...NEW_HOSPITAL, secondaryContact: { firstName: '', lastName: '', designation: '', email: '', mobile: '' } });
    expect(r.hospital.address).toEqual(NEW_HOSPITAL.address);
    // dialing code and language from Nepal's settings; nothing verified yet
    expect(r.hospital.primaryContact).toEqual({
      ...NEW_HOSPITAL.primaryContact, dialCode: '+977', preferredLanguage: 'ne', verification: { email: { status: 'UNVERIFIED' }, mobile: { status: 'UNVERIFIED' } },
    });
    expect(r.hospital.secondaryContact).toBeUndefined();
    expect(r.admin.email).toBe('brt.admin@brt.test');
    const both = await api.hospital.create({
      ...NEW_HOSPITAL, code: 'DHN', adminEmail: 'dhn.admin@dhn.test',
      secondaryContact: { firstName: 'Hari', lastName: 'Rai', designation: 'IT administrator', email: 'HARI@dhn.test', mobile: '985 200 0002', preferredLanguage: 'en' },
    });
    // the secondary contact has the same fields and defaults as the primary
    expect(both.hospital.secondaryContact).toEqual({
      firstName: 'Hari', lastName: 'Rai', designation: 'IT administrator', email: 'hari@dhn.test', dialCode: '+977', mobile: '9852000002', preferredLanguage: 'en',
      verification: { email: { status: 'UNVERIFIED' }, mobile: { status: 'UNVERIFIED' } },
    });
  });

  it('seeded hospitals have full addresses and two contacts; staff have emails', async () => {
    await loginAs('ktm.admin');
    const h = await api.hospital.get({ hospitalId: hid('KTM') });
    expect(h.address).toMatchObject({ country: 'Nepal', state: 'Bagmati Province', city: 'Kathmandu' });
    expect(h.primaryContact.email).toBe('ktm.admin@karuna.test');
    expect(h.secondaryContact).toMatchObject({ designation: 'IT administrator', dialCode: '+977', verification: { email: { status: 'VERIFIED' } } });
    expect(h).toMatchObject({ timeZone: 'Asia/Kathmandu', businessEmail: 'info@ktm.karuna.test', address: { district: 'Kathmandu', postalCode: '44600' } });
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

  it('the platform admin edits name, type, address and contacts; the code and active flag stay; others are refused', async () => {
    await loginAs('platform');
    const h = await api.hospital.get({ hospitalId: hid('KTM') });
    const body = {
      name: 'Bagmati Valley Teaching Hospital',
      type: 'SUPER_SPECIALTY' as const,
      legalName: h.legalName,
      ownershipType: h.ownershipType,
      registrations: h.registrations,
      address: { ...h.address, street: 'Ring Road, Ward 4' },
      phone: '01-4400000',
      timeZone: h.timeZone,
      primaryContact: { ...h.primaryContact, email: 'new.person@ktm.test' },
    };
    const u = await api.hospital.update({ hospitalId: h.id }, body);
    expect(u).toMatchObject({ code: 'KTM', name: body.name, type: 'SUPER_SPECIALTY', phone: '01-4400000', active: true, address: { street: 'Ring Road, Ward 4' } });
    expect(u.secondaryContact).toBeUndefined(); // omitted = removed
    // a new email must be verified again; the unchanged mobile keeps its verification
    expect(u.primaryContact.verification.email.status).toBe('UNVERIFIED');
    expect(u.primaryContact.verification.mobile.status).toBe('VERIFIED');
    expect((await errorOf(() => api.hospital.update({ hospitalId: h.id }, { ...body, address: { ...body.address, state: '' } }))).fieldErrors).toHaveProperty(['address.state']);
    expect((await errorOf(() => api.hospital.update({ hospitalId: 'hos-nope' }, body))).code).toBe('NOT_FOUND');
    expect(loadDb().auditLogs.some((a) => a.entity === 'Hospital' && a.action === 'UPDATE' && a.entityId === h.id)).toBe(true);
    await loginAs('ltp.admin');
    expect((await errorOf(() => api.hospital.update({ hospitalId: hid('LTP') }, body))).code).toBe('FORBIDDEN');
  });
});

describe('primary contact verification', () => {
  const lastCode = (to: string) => {
    const n = [...loadDb().notifications].reverse().find((x) => x.to === to && x.template === 'CONTACT_CODE')!;
    return /\b(\d{6})\b/.exec(n.body ?? "")![1]!;
  };

  it('defaults the dialing code and language from the address country', async () => {
    await loginAs('platform');
    const us = { country: 'United States', state: 'Illinois', city: 'Springfield', street: '1 Main St', postalCode: '62701' };
    const r = await api.hospital.create({ ...NEW_HOSPITAL, address: us, registrations: { stateEntityId: 'X1', ein: '12-3456789', stateFacilityLicense: 'IL-9' } });
    expect(r.hospital.primaryContact).toMatchObject({ dialCode: '+1', preferredLanguage: 'en', mobile: '9852000001' });
    const own = await api.hospital.create({ ...NEW_HOSPITAL, code: 'BR2', adminEmail: 'br2@brt.test', primaryContact: { ...NEW_HOSPITAL.primaryContact, dialCode: '+91', mobile: '98520 00001', preferredLanguage: 'hi', middleName: 'Kumari' } });
    expect(own.hospital.primaryContact).toMatchObject({ dialCode: '+91', mobile: '9852000001', preferredLanguage: 'hi', middleName: 'Kumari' });
  });

  it('a new hospital goes live once the email is verified; the mobile is verified separately', async () => {
    await loginAs('platform');
    const { hospital } = await api.hospital.create(NEW_HOSPITAL);
    const id = { hospitalId: hospital.id };
    expect(hospital).toMatchObject({ active: false });
    expect(hospital.activatedAt).toBeUndefined();
    // cannot be switched on by hand first
    expect((await errorOf(() => api.hospital.activate(id))).fieldErrors?.active).toContain('Verify');

    const sent = await api.hospital.sendContactCode(id, { channel: 'EMAIL' });
    expect(sent.sentTo).toBe('gita@brt.test');
    expect(loadDb().notifications.some((n) => n.channel === 'EMAIL' && n.to === 'gita@brt.test')).toBe(true);
    expect((await api.hospital.get(id)).primaryContact.verification.email.status).toBe('PENDING');
    // a wrong code counts as a try and changes nothing
    expect((await errorOf(() => api.hospital.verifyContact(id, { channel: 'EMAIL', code: '000000' }))).fieldErrors?.code).toBe('Wrong code');
    const ok = await api.hospital.verifyContact(id, { channel: 'EMAIL', code: lastCode('gita@brt.test') });
    expect(ok.primaryContact.verification.email).toMatchObject({ status: 'VERIFIED', verifiedBy: uidOf('platform') });
    expect(ok.primaryContact.verification.email.verifiedAt).toBeTruthy();
    expect(ok).toMatchObject({ active: true });
    expect(ok.activatedAt).toBeTruthy();
    expect((await errorOf(() => api.hospital.sendContactCode(id, { channel: 'EMAIL' }))).code).toBe('VALIDATION');

    await api.hospital.sendContactCode(id, { channel: 'MOBILE' });
    expect(loadDb().notifications.some((n) => n.channel === 'SMS' && n.to === '+977 9852000001')).toBe(true);
    const both = await api.hospital.verifyContact(id, { channel: 'MOBILE', code: lastCode('+977 9852000001') });
    expect(both.primaryContact.verification.mobile.status).toBe('VERIFIED');
    expect(loadDb().auditLogs.filter((a) => a.action === 'VERIFY_CONTACT' && a.entityId === hospital.id)).toHaveLength(2);
  });

  it('five wrong codes void the code; only the platform admin verifies', async () => {
    await loginAs('platform');
    const { hospital } = await api.hospital.create(NEW_HOSPITAL);
    const id = { hospitalId: hospital.id };
    await api.hospital.sendContactCode(id, { channel: 'MOBILE' });
    for (let i = 0; i < 4; i++) await errorOf(() => api.hospital.verifyContact(id, { channel: 'MOBILE', code: '000000' }));
    expect((await errorOf(() => api.hospital.verifyContact(id, { channel: 'MOBILE', code: '000000' }))).fieldErrors?.code).toContain('Too many');
    expect((await errorOf(() => api.hospital.verifyContact(id, { channel: 'MOBILE', code: lastCode('+977 9852000001') }))).fieldErrors?.code).toContain('send a new one');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.hospital.sendContactCode(id, { channel: 'EMAIL' }))).code).toContain('FORBIDDEN');
  });

  it('verifies the secondary contact the same way; that does not activate the hospital', async () => {
    await loginAs('platform');
    const secondaryContact = { firstName: 'Hari', lastName: 'Rai', designation: 'IT administrator', email: 'hari@brt.test', mobile: '9852000002' };
    const { hospital } = await api.hospital.create({ ...NEW_HOSPITAL, secondaryContact });
    const id = { hospitalId: hospital.id };
    const sent = await api.hospital.sendContactCode(id, { contact: 'SECONDARY', channel: 'EMAIL' });
    expect(sent).toMatchObject({ contact: 'SECONDARY', sentTo: 'hari@brt.test' });
    expect(loadDb().notifications.find((n) => n.to === 'hari@brt.test')?.body).toContain('secondary contact');
    // the primary's code does not fit the secondary's email
    await api.hospital.sendContactCode(id, { channel: 'EMAIL' });
    expect((await errorOf(() => api.hospital.verifyContact(id, { contact: 'SECONDARY', channel: 'EMAIL', code: lastCode('gita@brt.test') }))).fieldErrors?.code).toBe('Wrong code');
    const ok = await api.hospital.verifyContact(id, { contact: 'SECONDARY', channel: 'EMAIL', code: lastCode('hari@brt.test') });
    expect(ok.secondaryContact?.verification.email).toMatchObject({ status: 'VERIFIED', verifiedBy: uidOf('platform') });
    expect(ok.primaryContact.verification.email.status).toBe('PENDING');
    expect(ok).toMatchObject({ active: false });
    // a changed secondary email is verified again; its open mobile code is kept while the number is unchanged
    await api.hospital.sendContactCode(id, { contact: 'SECONDARY', channel: 'MOBILE' });
    const { verification: _p, ...primary } = ok.primaryContact;
    const edited = await api.hospital.update(id, { ...NEW_HOSPITAL, primaryContact: primary, secondaryContact: { ...secondaryContact, email: 'hari.rai@brt.test' } });
    expect(edited.secondaryContact?.verification).toMatchObject({ email: { status: 'UNVERIFIED' }, mobile: { status: 'PENDING' } });
    expect(loadDb().contactCodes.filter((c) => c.hospitalId === hospital.id).map((c) => `${c.contact}:${c.channel}`).sort()).toEqual(['PRIMARY:EMAIL', 'SECONDARY:MOBILE']);
    // a hospital without a secondary contact
    const other = await api.hospital.create({ ...NEW_HOSPITAL, code: 'BR3', adminEmail: 'br3@brt.test' });
    expect((await errorOf(() => api.hospital.sendContactCode({ hospitalId: other.hospital.id }, { contact: 'SECONDARY', channel: 'EMAIL' }))).fieldErrors).toHaveProperty('contact');
  });
});

describe('organization address and contact details', () => {
  const fields = async (body: object) => (await errorOf(() => api.hospital.create(body as typeof NEW_HOSPITAL))).fieldErrors ?? {};

  it('needs a standard time zone and a business phone; the business email is optional', async () => {
    await loginAs('platform');
    expect(Object.keys(await fields({ ...NEW_HOSPITAL, timeZone: '', phone: '' })).sort()).toEqual(['phone', 'timeZone']);
    expect(Object.keys(await fields({ ...NEW_HOSPITAL, timeZone: 'Nepal Time', businessEmail: 'nope' })).sort()).toEqual(['businessEmail', 'timeZone']);
    const r = await api.hospital.create({ ...NEW_HOSPITAL, timeZone: 'asia/kathmandu', businessEmail: ' Info@BRT.test ' });
    expect(r.hospital).toMatchObject({ timeZone: 'Asia/Kathmandu', businessEmail: 'info@brt.test' });
    const plain = await api.hospital.create({ ...NEW_HOSPITAL, code: 'BR2', adminEmail: 'br2@brt.test', timeZone: 'America/Chicago' });
    expect(plain.hospital.businessEmail).toBeUndefined();
    expect(plain.hospital.timeZone).toBe('America/Chicago');
  });

  it('asks for the address parts the country uses, in its formats', async () => {
    await loginAs('platform');
    // Nepal: district required, postal code optional with 5 digits
    expect(Object.keys(await fields({ ...NEW_HOSPITAL, address: { ...NEW_HOSPITAL.address, district: '', postalCode: '5661' } })).sort()).toEqual(['address.district', 'address.postalCode']);
    // India: state, district and a 6-digit PIN code required
    const india = { country: 'India', state: 'Bihar', city: 'Patna', street: 'Fraser Road' };
    const reg = { cin: 'U85110BR2010PTC015432', pan: 'AAACP1234Q', clinicalEstablishment: 'BR-CE-1' };
    expect(Object.keys(await fields({ ...NEW_HOSPITAL, address: india, registrations: reg })).sort()).toEqual(['address.district', 'address.postalCode']);
    const ok = await api.hospital.create({ ...NEW_HOSPITAL, address: { ...india, district: 'Patna', postalCode: '800001' }, registrations: reg, timeZone: 'Asia/Kolkata' });
    expect(ok.hospital.address).toMatchObject({ district: 'Patna', postalCode: '800001' });
  });

  it('deactivates a hospital only with the admin\'s own password, and activates it again', async () => {
    await loginAs('platform');
    const id = { hospitalId: hid('KTM') };
    expect((await errorOf(() => api.hospital.deactivate(id, { password: '' }))).fieldErrors).toEqual({ password: 'Enter your password' });
    expect((await errorOf(() => api.hospital.deactivate(id, { password: 'wrong' }))).fieldErrors).toEqual({ password: 'Wrong password' });
    expect((await api.hospital.get(id)).active).toBe(true);
    const off = await api.hospital.deactivate(id, { password: 'demo123', reason: ' Subscription  unpaid ' });
    expect(off).toMatchObject({ active: false, deactivationReason: 'Subscription unpaid' });
    expect(off.deactivatedAt).toBeTruthy();
    expect((await api.booking.listHospitals()).some((h) => h.id === id.hospitalId)).toBe(false);
    expect((await errorOf(() => api.hospital.deactivate(id, { password: 'demo123' }))).fieldErrors?.active).toBe('The hospital is already inactive');
    const on = await api.hospital.activate(id);
    expect(on.active).toBe(true);
    expect(on.deactivatedAt).toBeUndefined();
    expect(loadDb().auditLogs.filter((a) => a.entityId === id.hospitalId && /ACTIVATE/.test(a.action)).map((a) => a.action)).toEqual(['DEACTIVATE', 'ACTIVATE']);
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.hospital.deactivate(id, { password: 'demo123' }))).code).toContain('FORBIDDEN');
  });

  it('starts with a paid subscription or the plan\'s free trial; the platform admin changes it later', async () => {
    await loginAs('platform');
    const { subscription: _s, ...noPlan } = NEW_HOSPITAL;
    expect((await fields(noPlan as typeof NEW_HOSPITAL))['subscription.planId']).toBe('Choose a subscription plan');
    expect((await fields({ ...NEW_HOSPITAL, subscription: { planId: 'plan-enterprise', months: 6 } }))['subscription.months']).toBe('Enterprise is offered for 12, 24, 36 months');
    expect((await fields({ ...NEW_HOSPITAL, subscription: { planId: 'plan-enterprise', trial: true, startsOn: '2031-01-01' } })))
      .toMatchObject({ 'subscription.trial': 'Enterprise has no free trial', 'subscription.startsOn': 'Choose a start within a year of today' });
    expect((await fields({ ...NEW_HOSPITAL, subscription: { planId: 'plan-starter', months: 1, startsOn: '2027-02-30' } }))['subscription.startsOn']).toBe('Enter a date such as 2027-01-15');
    // billing must fit the length evenly
    expect(await fields({ ...NEW_HOSPITAL, subscription: { planId: 'plan-standard', months: 6, billingFrequency: 'YEARLY' } })).toEqual({ 'subscription.billingFrequency': 'Choose a billing frequency that fits the length' });
    expect(await fields({ ...NEW_HOSPITAL, subscription: { planId: 'plan-standard', months: 6 } } as unknown as typeof NEW_HOSPITAL)).toEqual({ 'subscription.billingFrequency': 'Choose the billing frequency' });
    const starters = (await api.plans.list()).find((p) => p.id === 'plan-starter')!.hospitalCount;
    const r = await api.hospital.create(NEW_HOSPITAL);
    const today = nptToday(mockNow());
    expect(r.hospital.subscription).toEqual({ planId: 'plan-standard', planName: 'Standard', trial: false, months: 12, billingFrequency: 'QUARTERLY', startsOn: today, endsOn: subscriptionEnd(today, 12) });
    // the edit form leaves the subscription alone
    const { id, primaryContact, secondaryContact, subscription, ...rest } = r.hospital;
    expect((await api.hospital.update({ hospitalId: id }, { ...rest, primaryContact, secondaryContact })).subscription).toEqual(subscription);
    // a free trial: the plan sets its length, from the chosen start; no paid period follows on its own
    const t1 = await api.hospital.create({ ...NEW_HOSPITAL, code: 'TRL', primaryContact: { ...NEW_HOSPITAL.primaryContact, email: 'trl@trl.test' }, adminEmail: 'trl.admin@trl.test',
      subscription: { planId: 'plan-starter', trial: true, startsOn: '2027-01-10' } });
    expect(t1.hospital.subscription).toEqual({ planId: 'plan-starter', planName: 'Starter', trial: true, trialDays: 14, startsOn: '2027-01-10', endsOn: '2027-01-23' });
    // later: the paid subscription; another trial is refused
    const hid = { hospitalId: t1.hospital.id };
    expect((await errorOf(() => api.hospital.changeSubscription(hid, { planId: 'plan-starter', trial: true })))
      .fieldErrors).toEqual({ 'subscription.trial': 'A free trial is only for a hospital\'s first subscription' });
    const paid = await api.hospital.changeSubscription(hid, { planId: 'plan-standard', months: 6, billingFrequency: 'HALF_YEARLY', startsOn: '2027-01-24' });
    expect(paid.subscription).toEqual({ planId: 'plan-standard', planName: 'Standard', trial: false, months: 6, billingFrequency: 'HALF_YEARLY', startsOn: '2027-01-24', endsOn: subscriptionEnd('2027-01-24', 6) });
    expect(loadDb().auditLogs.some((a) => a.entityId === hid.hospitalId && a.action === 'CHANGE_SUBSCRIPTION')).toBe(true);
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.hospital.changeSubscription(hid, { planId: 'plan-standard', months: 6 }))).code).toContain('FORBIDDEN');
    await loginAs('platform');
    // a retired plan can't be chosen; the plan list counts the hospitals that hold each plan
    const plans = await api.plans.list();
    const enterprise = plans.find((p) => p.id === 'plan-enterprise')!;
    await api.plans.deactivate({ planId: enterprise.id }, { password: 'demo123' });
    expect((await fields({ ...NEW_HOSPITAL, code: 'NEW', adminEmail: 'n@n.test', subscription: { planId: 'plan-enterprise', months: 12 } }))['subscription.planId']).toBe('Choose an active plan');
    expect((await api.plans.list()).find((p) => p.id === 'plan-starter')!.hospitalCount).toBe(starters);
    expect((await api.hospital.list()).every((h) => h.subscription)).toBe(true);
  });

  it('the client admin can be given with the same fields as a contact', async () => {
    await loginAs('platform');
    const admin = { firstName: 'Sita', middleName: 'Kumari', lastName: 'Sharma', designation: 'IT administrator', email: 'Sita@BRT.test', mobile: '9851012345' };
    expect(Object.keys(await fields({ ...NEW_HOSPITAL, adminName: undefined, adminEmail: undefined, admin: { ...admin, designation: '', mobile: '' } })).sort())
      .toEqual(['admin.designation', 'admin.mobile']);
    const r = await api.hospital.create({ ...NEW_HOSPITAL, adminName: undefined, adminEmail: undefined, admin });
    expect(r.admin).toMatchObject({ name: 'Sita Kumari Sharma', email: 'sita@brt.test', phone: '+977 9851012345', designation: 'IT administrator', preferredLanguage: 'ne' });
    // the login email must still be unused
    expect((await fields({ ...NEW_HOSPITAL, code: 'BR3', admin }))['admin.email']).toBe('This email is already used');
  });

  it('a country can leave parts out: they are not asked and not stored', async () => {
    await loginAs('platform');
    const def = (await api.countries.list()).find((c) => c.code === 'DEFAULT')!;
    await api.countries.save({ code: 'AE' }, {
      ...def, name: 'United Arab Emirates', aliases: ['UAE'], dialCode: '+971', timeZones: ['Asia/Dubai'],
      address: { ...def.address, line2: 'NOT_USED', state: 'REQUIRED', stateLabel: 'Emirate', district: 'NOT_USED', postalCode: 'NOT_USED' },
    });
    expect((await api.countries.list()).find((c) => c.code === 'AE')?.address.line2).toBe('NOT_USED');
    const uae = { country: 'UAE', state: 'Dubai', district: 'Deira', city: 'Dubai', street: 'Al Rigga Road', line2: 'Floor 3', postalCode: '00000' };
    const r = await api.hospital.create({ ...NEW_HOSPITAL, address: uae, registrations: {}, timeZone: 'Asia/Dubai' });
    expect(r.hospital.address).toEqual({ country: 'UAE', state: 'Dubai', city: 'Dubai', street: 'Al Rigga Road' });
    expect(r.hospital.primaryContact.dialCode).toBe('+971');
    expect((await fields({ ...NEW_HOSPITAL, code: 'AE2', address: { ...uae, state: '' }, registrations: {} }))['address.state']).toBe('Enter the emirate');
  });
});
