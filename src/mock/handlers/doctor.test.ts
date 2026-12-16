import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../api/client';
import type { UpsertAssignmentRequest } from '../../dto';
import { loadDb } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';

beforeEach(setupMock);

const hid = (code: string) => loadDb().hospitals.find((h) => h.code === code)!.id;
const did = (code: string, name: string) => loadDb().departments.find((d) => d.hospitalId === hid(code) && d.name === name)!.id;
const profile = (id: string) => loadDb().doctorProfiles.find((p) => p.id === id)!;

const newDoctor = { name: 'Dr. Asha Lama', licenseNumber: '15001', qualifications: 'MBBS, MD (Cardiology)', specialty: 'Cardiologist' };
const assignmentBody: UpsertAssignmentRequest = {
  feePaisa: 120000,
  mode: 'SLOT',
  active: true,
  schedule: { days: [{ weekday: 'SUNDAY', sessions: [{ start: '10:00', end: '13:00', slotMinutes: 20 }] }] },
};

const approval = (profileId: string, code: string) => loadDb().doctorApprovals.find((a) => a.doctorProfileId === profileId && a.hospitalId === hid(code));

/** The KTM client admin adds a new doctor to Cardiology (approved at KTM at once). Returns the profile id. */
async function newKtmDoctor(): Promise<string> {
  await loginAs('ktm.admin');
  const created = await api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor);
  return created.profile.id;
}

describe('the client admin adds and approves doctors', () => {
  it('create -> APPROVED here with an inactive assignment; suspend needs a note; reinstate', async () => {
    await loginAs('ktm.admin');
    const KTM = hid('KTM');
    const cardio = did('KTM', 'Cardiology');
    const created = await api.doctor.createProfile({ departmentId: cardio }, newDoctor);
    expect(created.profile).toMatchObject({ licenseNumber: '15001', tier: 'STANDARD' });
    expect(created.approval).toEqual({ doctorProfileId: created.profile.id, hospitalId: KTM, status: 'APPROVED' });
    expect(created.assignment).toMatchObject({ doctorProfileId: created.profile.id, hospitalId: KTM, departmentId: cardio, active: false, feePaisa: 0 });
    const p = { hospitalId: KTM, doctorProfileId: created.profile.id };
    expect((await errorOf(() => api.doctor.review(p, { decision: 'APPROVE' }))).code).toBe('VALIDATION'); // already approved
    expect((await errorOf(() => api.doctor.review(p, { decision: 'REJECT', note: 'x' }))).code).toBe('VALIDATION'); // only draft or pending
    expect((await errorOf(() => api.doctor.review(p, { decision: 'SUSPEND' }))).code).toBe('VALIDATION'); // note needed
    expect(await api.doctor.review(p, { decision: 'SUSPEND', note: 'Complaint' })).toMatchObject({ status: 'SUSPENDED', reviewNote: 'Complaint' });
    expect((await api.doctor.review(p, { decision: 'APPROVE' })).status).toBe('APPROVED');
    const actions = loadDb().auditLogs.filter((a) => a.entity === 'DoctorProfile' && a.entityId === created.profile.id).map((a) => a.action);
    expect(actions).toEqual(['CREATE', 'REVIEW', 'REVIEW']);
  });

  it('the client admin approves the seeded pending doctor, which alone makes them bookable; a rejected one can be approved too', async () => {
    expect((await api.booking.searchDoctors()).map((r) => r.profile.id)).not.toContain('dp-khadka');
    await loginAs('pkr.admin');
    const pending = await api.doctor.hospitalDoctors({ hospitalId: hid('PKR') }, { status: 'PENDING' });
    expect(pending.map((x) => x.profile.id)).toEqual(['dp-khadka']);
    await api.doctor.review({ hospitalId: hid('PKR'), doctorProfileId: 'dp-khadka' }, { decision: 'APPROVE' });
    expect((await api.booking.searchDoctors()).map((r) => r.profile.id)).toContain('dp-khadka');
    await loginAs('ltp.admin');
    expect((await api.doctor.review({ hospitalId: hid('LTP'), doctorProfileId: 'dp-neupane' }, { decision: 'APPROVE' })).status).toBe('APPROVED');
  });

  it('suspending at one hospital leaves the doctor bookable at the others', async () => {
    const p = { hospitalId: hid('KTM'), doctorProfileId: 'dp-adhikari' };
    await loginAs('ktm.admin');
    await api.doctor.review(p, { decision: 'SUSPEND', note: 'Complaint' });
    expect(approval('dp-adhikari', 'LTP')!.status).toBe('APPROVED');
    const found = await api.booking.getDoctor({ doctorProfileId: 'dp-adhikari' });
    expect(found.assignments.map((a) => a.hospitalId)).toEqual([hid('LTP')]);
    expect((await api.doctor.hospitalDoctors({ hospitalId: hid('KTM') }, { status: 'SUSPENDED' })).map((x) => x.profile.id)).toEqual(['dp-adhikari']);
  });

  it('department heads, other hospitals and the platform admin cannot add, edit, schedule or approve doctors', async () => {
    const body = { feePaisa: 1000, mode: 'SLOT' as const, active: true, schedule: { days: [] } };
    await loginAs('ktm.head.cardio');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.linkExisting({ departmentId: did('KTM', 'Cardiology') }, { doctorProfileId: 'dp-gurung' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.updateProfile({ doctorProfileId: 'dp-shrestha' }, { name: 'x', licenseNumber: '1', qualifications: 'x' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.upsertAssignment({ departmentId: did('KTM', 'Cardiology'), doctorProfileId: 'dp-shrestha' }, body))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.findByLicense({ licenseNumber: '7421' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.review({ hospitalId: hid('KTM'), doctorProfileId: 'dp-shrestha' }, { decision: 'SUSPEND', note: 'x' }))).code).toBe('FORBIDDEN');
    // ...but a head still reads the department's doctors
    expect((await api.doctor.listForDepartment({ departmentId: did('KTM', 'Cardiology') })).length).toBeGreaterThan(0);
    await loginAs('ltp.admin');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.doctor.updateProfile({ doctorProfileId: 'dp-shrestha' }, { name: 'x', licenseNumber: '1', qualifications: 'x' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.review({ hospitalId: hid('PKR'), doctorProfileId: 'dp-khadka' }, { decision: 'APPROVE' }))).code).toBe('TENANT_FORBIDDEN');
    // a doctor with no assignment here has no approval here
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.doctor.review({ hospitalId: hid('KTM'), doctorProfileId: 'dp-khadka' }, { decision: 'APPROVE' }))).code).toBe('NOT_FOUND');
    await loginAs('platform');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.review({ hospitalId: hid('PKR'), doctorProfileId: 'dp-khadka' }, { decision: 'APPROVE' }))).code).toBe('FORBIDDEN');
  });

  it('validates the create request and refuses a duplicate license number, pointing to link', async () => {
    await loginAs('ktm.admin');
    const cardio = did('KTM', 'Cardiology');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: cardio }, { name: '', licenseNumber: '', qualifications: '' }))).code).toBe('VALIDATION');
    const dup = await errorOf(() => api.doctor.createProfile({ departmentId: cardio }, { ...newDoctor, licenseNumber: ' 7421 ' }));
    expect(dup.code).toBe('VALIDATION');
    expect(dup.message.toLowerCase()).toContain('link');
    expect(loadDb().doctorProfiles.filter((p) => p.licenseNumber === '7421')).toHaveLength(1);
  });
});

describe('re-approval', () => {
  it('an identity change by a client admin keeps their own hospital approved and sends the others back to PENDING', async () => {
    await loginAs('ktm.admin');
    const base = { name: 'Dr. Sunita Adhikari', licenseNumber: '6310', qualifications: 'MBBS, MD (General Practice)', specialty: 'General Physician' };
    const params = { doctorProfileId: 'dp-adhikari' };
    await api.doctor.updateProfile(params, { ...base, specialty: 'Family doctor' });
    expect([approval('dp-adhikari', 'KTM')!.status, approval('dp-adhikari', 'LTP')!.status]).toEqual(['APPROVED', 'APPROVED']);
    for (const change of [{ licenseNumber: '6311' }, { name: 'Dr. S. Adhikari' }, { qualifications: 'MBBS' }, { photoUrl: 'https://x/y.jpg' }]) {
      await loginAs('ltp.admin');
      if (approval('dp-adhikari', 'LTP')!.status !== 'APPROVED') await api.doctor.review({ hospitalId: hid('LTP'), doctorProfileId: 'dp-adhikari' }, { decision: 'APPROVE' });
      await loginAs('ktm.admin');
      const cur = profile('dp-adhikari');
      await api.doctor.updateProfile(params, { name: cur.name, licenseNumber: cur.licenseNumber, qualifications: cur.qualifications, photoUrl: cur.photoUrl, ...change });
      expect([approval('dp-adhikari', 'KTM')!.status, approval('dp-adhikari', 'LTP')!.status]).toEqual(['APPROVED', 'PENDING']);
    }
  });

  it('changing the fee or schedule of the assignment leaves the doctor APPROVED', async () => {
    await loginAs('ktm.admin');
    const cardio = did('KTM', 'Cardiology');
    const a = await api.doctor.upsertAssignment({ departmentId: cardio, doctorProfileId: 'dp-shrestha' }, { ...assignmentBody, feePaisa: 200000, mode: 'TOKEN', schedule: { days: [{ weekday: 'MONDAY', sessions: [{ start: '09:00', end: '12:00', tokenLimit: 30 }] }] } });
    expect(a).toMatchObject({ feePaisa: 200000, mode: 'TOKEN', active: true, departmentId: cardio, hospitalId: hid('KTM') });
    expect(approval('dp-shrestha', 'KTM')!.status).toBe('APPROVED');
    expect((await api.doctor.upsertAssignment({ departmentId: cardio, doctorProfileId: 'dp-shrestha' }, { ...assignmentBody, active: false })).active).toBe(false);
    expect(loadDb().auditLogs.some((x) => x.entity === 'DoctorAssignment')).toBe(true);
  });

  it('validates assignments', async () => {
    await loginAs('ktm.admin');
    const p = { departmentId: did('KTM', 'Cardiology'), doctorProfileId: 'dp-shrestha' };
    expect((await errorOf(() => api.doctor.upsertAssignment(p, { ...assignmentBody, feePaisa: -1 }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.upsertAssignment(p, { ...assignmentBody, feePaisa: 10.5 }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.upsertAssignment(p, { ...assignmentBody, schedule: { days: [{ weekday: 'SUNDAY', sessions: [{ start: '13:00', end: '10:00', slotMinutes: 20 }] }] } }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.upsertAssignment(p, { ...assignmentBody, schedule: { days: [{ weekday: 'SUNDAY', sessions: [{ start: '10:00', end: '13:00' }] }] } }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.upsertAssignment({ ...p, doctorProfileId: 'dp-nobody' }, assignmentBody))).code).toBe('NOT_FOUND');
  });
});

describe('find and link', () => {
  it('findByLicense returns any profile and 404 otherwise', async () => {
    await loginAs('ktm.admin');
    expect((await api.doctor.findByLicense({ licenseNumber: '12980' })).id).toBe('dp-khadka');
    expect((await api.doctor.findByLicense({ licenseNumber: '7421' })).id).toBe('dp-shrestha');
    expect((await errorOf(() => api.doctor.findByLicense({ licenseNumber: '99999' }))).code).toBe('NOT_FOUND');
  });

  it('linking within the same hospital reuses the hospital approval and creates no second profile', async () => {
    await loginAs('ktm.admin');
    const before = loadDb().doctorProfiles.length;
    const linked = await api.doctor.linkExisting({ departmentId: did('KTM', 'Pediatrics') }, { doctorProfileId: 'dp-shrestha' });
    expect(linked.approval.status).toBe('APPROVED');
    expect(linked.assignment).toMatchObject({ departmentId: did('KTM', 'Pediatrics'), active: false });
    expect(loadDb().doctorProfiles).toHaveLength(before);
    expect(loadDb().doctorApprovals.filter((a) => a.doctorProfileId === 'dp-shrestha')).toHaveLength(1);
    expect((await errorOf(() => api.doctor.linkExisting({ departmentId: did('KTM', 'Pediatrics') }, { doctorProfileId: 'dp-shrestha' }))).code).toBe('VALIDATION');
  });

  it('linking at another hospital approves the doctor there at once; unknown ids are NOT_FOUND', async () => {
    const id = await newKtmDoctor();
    await loginAs('ltp.admin');
    const linked = await api.doctor.linkExisting({ departmentId: did('LTP', 'Dermatology') }, { doctorProfileId: id });
    expect(linked.assignment.hospitalId).toBe(hid('LTP'));
    expect(linked.approval).toMatchObject({ hospitalId: hid('LTP'), status: 'APPROVED' });
    expect((await errorOf(() => api.doctor.linkExisting({ departmentId: did('LTP', 'Dermatology') }, { doctorProfileId: 'dp-nobody' }))).code).toBe('NOT_FOUND');
  });
});

describe('lists, visibility and leaves', () => {
  it('lists the doctors of a department; other hospitals are TENANT_FORBIDDEN', async () => {
    await loginAs('ktm.admin');
    const list = await api.doctor.listForDepartment({ departmentId: did('KTM', 'Cardiology') });
    expect(list.map((x) => x.profile.id).sort()).toEqual(['dp-karki', 'dp-shrestha']);
    expect((await errorOf(() => api.doctor.listForDepartment({ departmentId: did('LTP', 'Dermatology') }))).code).toBe('TENANT_FORBIDDEN');
  });

  it('a receptionist sees only the departments of their desks', async () => {
    await loginAs('ktm.desk2'); // desk 2: gm, peds, ortho
    expect((await api.doctor.listForDepartment({ departmentId: did('KTM', 'Orthopedics') })).length).toBeGreaterThan(0);
    expect((await errorOf(() => api.doctor.listForDepartment({ departmentId: did('KTM', 'Cardiology') }))).code).toBe('FORBIDDEN');
  });

  it('getProfile and listAssignments respect the hospital', async () => {
    await loginAs('ktm.admin');
    expect((await api.doctor.getProfile({ doctorProfileId: 'dp-adhikari' })).licenseNumber).toBe('6310');
    expect((await api.doctor.listAssignments({ doctorProfileId: 'dp-adhikari' })).map((a) => a.hospitalId)).toEqual([hid('KTM')]);
    await loginAs('dr.adhikari');
    expect(await api.doctor.listAssignments({ doctorProfileId: 'dp-adhikari' })).toHaveLength(2);
    expect((await errorOf(() => api.doctor.listAssignments({ doctorProfileId: 'dp-karki' }))).code).toBe('FORBIDDEN');
    await loginAs('platform');
    expect((await errorOf(() => api.doctor.listAssignments({ doctorProfileId: 'dp-adhikari' }))).code).toBe('FORBIDDEN');
  });

  it('the client admin adds and removes leave; duplicates, heads and other hospitals fail', async () => {
    await loginAs('ktm.admin');
    const params = { hospitalId: hid('KTM'), doctorProfileId: 'dp-shrestha' };
    const leave = await api.doctor.addLeave(params, { date: '2026-12-09', reason: 'Conference' });
    expect(leave).toMatchObject({ doctorProfileId: 'dp-shrestha', hospitalId: hid('KTM'), date: '2026-12-09' });
    expect((await errorOf(() => api.doctor.addLeave(params, { date: '2026-12-09', reason: 'again' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.addLeave(params, { date: 'soon', reason: 'x' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.addLeave({ ...params, doctorProfileId: 'dp-tamang' }, { date: '2026-12-10', reason: 'x' }))).code).toBe('FORBIDDEN'); // not at KTM
    await loginAs('ktm.head.cardio');
    expect((await api.doctor.listLeaves({ doctorProfileId: 'dp-shrestha' })).map((l) => l.id)).toEqual([leave.id]); // heads read
    expect((await errorOf(() => api.doctor.addLeave(params, { date: '2026-12-10', reason: 'x' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.removeLeave({ leaveId: leave.id }))).code).toBe('FORBIDDEN');
    await loginAs('ltp.admin');
    expect((await errorOf(() => api.doctor.removeLeave({ leaveId: leave.id }))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.admin');
    expect(await api.doctor.removeLeave({ leaveId: leave.id })).toEqual({ ok: true });
    expect((await errorOf(() => api.doctor.removeLeave({ leaveId: leave.id }))).code).toBe('NOT_FOUND');
    expect(loadDb().auditLogs.filter((a) => a.entity === 'DoctorLeave').map((a) => a.action)).toEqual(['CREATE', 'DELETE']);
  });
});

describe('platform admin doctor directory', () => {
  it('lists every doctor with approvals and assignments, searchable, and opens one doctor in full', async () => {
    await loginAs('platform');
    const all = await api.doctor.listProfiles({ size: 100 });
    expect(all.total).toBe(loadDb().doctorProfiles.length);
    expect(all.items.map((x) => x.profile.name)).toEqual([...all.items.map((x) => x.profile.name)].sort((a, b) => a.localeCompare(b)));
    const adhikari = all.items.find((x) => x.profile.id === 'dp-adhikari')!;
    expect(adhikari.approvals.map((a) => a.hospitalId).sort()).toEqual([hid('KTM'), hid('LTP')].sort());
    expect((await api.doctor.listProfiles({ q: '7421' })).items.map((x) => x.profile.id)).toEqual(['dp-shrestha']);
    expect((await api.doctor.listProfiles({ q: 'dermat' })).items.map((x) => x.profile.id).sort()).toEqual(['dp-neupane', 'dp-tamang']);
    const one = await api.doctor.overview({ doctorProfileId: 'dp-neupane' });
    expect(one.approvals).toEqual([expect.objectContaining({ status: 'REJECTED', reviewNote: expect.any(String) })]);
    expect(one.assignments).toHaveLength(1);
    expect((await errorOf(() => api.doctor.overview({ doctorProfileId: 'dp-nobody' }))).code).toBe('NOT_FOUND');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.doctor.listProfiles())).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.overview({ doctorProfileId: 'dp-shrestha' }))).code).toBe('FORBIDDEN');
  });

  it('the platform admin edits any profile; an identity change sends every approved hospital back to PENDING', async () => {
    await loginAs('platform');
    const cur = profile('dp-gurung');
    const base = { name: cur.name, licenseNumber: cur.licenseNumber, qualifications: cur.qualifications, specialty: cur.specialty };
    expect((await api.doctor.updateProfile({ doctorProfileId: 'dp-gurung' }, { ...base, specialty: 'Child specialist' })).specialty).toBe('Child specialist');
    expect(approval('dp-gurung', 'KTM')!.status).toBe('APPROVED');
    await api.doctor.updateProfile({ doctorProfileId: 'dp-gurung' }, { ...base, qualifications: 'MBBS, MD (Pediatrics), FRCPCH' });
    expect(approval('dp-gurung', 'KTM')!.status).toBe('PENDING');
    expect((await errorOf(() => api.doctor.updateProfile({ doctorProfileId: 'dp-gurung' }, { ...base, licenseNumber: '7421' }))).code).toBe('VALIDATION');
  });
});
