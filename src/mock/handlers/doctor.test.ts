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

/** Cardiology head creates and submits a new doctor; the KTM client admin approves them. Returns the profile id. */
async function approvedNewDoctor(): Promise<string> {
  await loginAs('ktm.head.cardio');
  const created = await api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor);
  await api.doctor.submit({ hospitalId: hid('KTM'), doctorProfileId: created.profile.id });
  await loginAs('ktm.admin');
  await api.doctor.review({ hospitalId: hid('KTM'), doctorProfileId: created.profile.id }, { decision: 'APPROVE' });
  await loginAs('ktm.head.cardio');
  return created.profile.id;
}

describe('approval flow (per hospital, by the client admin)', () => {
  it('create -> DRAFT here with an inactive assignment; submit -> PENDING; reject needs a note; resubmit; approve', async () => {
    await loginAs('ktm.head.cardio');
    const KTM = hid('KTM');
    const cardio = did('KTM', 'Cardiology');
    const created = await api.doctor.createProfile({ departmentId: cardio }, newDoctor);
    expect(created.profile).toMatchObject({ licenseNumber: '15001', tier: 'STANDARD' });
    expect(created.approval).toEqual({ doctorProfileId: created.profile.id, hospitalId: KTM, status: 'DRAFT' });
    expect(created.assignment).toMatchObject({ doctorProfileId: created.profile.id, hospitalId: KTM, departmentId: cardio, active: false, feePaisa: 0 });
    const id = created.profile.id;
    const p = { hospitalId: KTM, doctorProfileId: id };

    expect((await api.doctor.submit(p)).status).toBe('PENDING');
    expect((await errorOf(() => api.doctor.submit(p))).code).toBe('VALIDATION');

    await loginAs('ktm.admin');
    const pending = await api.doctor.hospitalDoctors({ hospitalId: KTM }, { status: 'PENDING' });
    expect(pending.map((q) => q.profile.id)).toEqual([id]);
    expect(pending[0].assignments).toHaveLength(1);

    expect((await errorOf(() => api.doctor.review(p, { decision: 'REJECT' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.review(p, { decision: 'REJECT', note: '  ' }))).code).toBe('VALIDATION');
    expect(await api.doctor.review(p, { decision: 'REJECT', note: 'Certificate unclear' })).toMatchObject({ status: 'REJECTED', reviewNote: 'Certificate unclear' });
    expect((await errorOf(() => api.doctor.review(p, { decision: 'APPROVE' }))).code).toBe('VALIDATION');

    await loginAs('ktm.head.cardio');
    const list = await api.doctor.listForDepartment({ departmentId: cardio });
    expect(list.find((x) => x.profile.id === id)!.approval).toMatchObject({ status: 'REJECTED', reviewNote: 'Certificate unclear' });
    expect((await api.doctor.submit(p)).status).toBe('PENDING');
    await loginAs('ktm.admin');
    const approved = await api.doctor.review(p, { decision: 'APPROVE' });
    expect(approved.status).toBe('APPROVED');
    expect(approved.reviewNote).toBeUndefined();
    expect(await api.doctor.hospitalDoctors({ hospitalId: KTM }, { status: 'PENDING' })).toEqual([]);
    const actions = loadDb().auditLogs.filter((a) => a.entity === 'DoctorProfile' && a.entityId === id).map((a) => a.action);
    expect(actions).toEqual(['CREATE', 'SUBMIT', 'REVIEW', 'SUBMIT', 'REVIEW']);
  });

  it('approving the seeded pending doctor alone makes them bookable (the assignment was set up already)', async () => {
    expect(loadDb().assignments.find((a) => a.id === 'as-khadka-1')).toMatchObject({ active: true });
    expect((await api.booking.searchDoctors()).map((r) => r.profile.id)).not.toContain('dp-khadka');
    await loginAs('pkr.admin');
    await api.doctor.review({ hospitalId: hid('PKR'), doctorProfileId: 'dp-khadka' }, { decision: 'APPROVE' });
    expect((await api.booking.searchDoctors()).map((r) => r.profile.id)).toContain('dp-khadka');
  });

  it('suspending at one hospital leaves the doctor bookable at the others', async () => {
    // Dr. Adhikari works at KTM and LTP.
    const p = { hospitalId: hid('KTM'), doctorProfileId: 'dp-adhikari' };
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.doctor.review(p, { decision: 'SUSPEND' }))).code).toBe('VALIDATION');
    expect(await api.doctor.review(p, { decision: 'SUSPEND', note: 'Complaint' })).toMatchObject({ status: 'SUSPENDED', reviewNote: 'Complaint' });
    expect(approval('dp-adhikari', 'LTP')!.status).toBe('APPROVED');
    const found = await api.booking.getDoctor({ doctorProfileId: 'dp-adhikari' });
    expect(found.assignments.map((a) => a.hospitalId)).toEqual([hid('LTP')]);
    const held = await api.doctor.hospitalDoctors({ hospitalId: hid('KTM') }, { status: 'SUSPENDED' });
    expect(held.map((x) => x.profile.id)).toEqual(['dp-adhikari']);
    expect((await api.doctor.review(p, { decision: 'APPROVE' })).status).toBe('APPROVED');
    expect((await errorOf(() => api.doctor.review(p, { decision: 'APPROVE' }))).code).toBe('VALIDATION');
  });

  it('only the client admin of that hospital reviews; the platform admin cannot approve or add doctors', async () => {
    const p = { hospitalId: hid('PKR'), doctorProfileId: 'dp-khadka' };
    await loginAs('pkr.head.gm');
    expect((await errorOf(() => api.doctor.review(p, { decision: 'APPROVE' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.hospitalDoctors({ hospitalId: hid('PKR') }))).code).toBe('FORBIDDEN');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.doctor.review(p, { decision: 'APPROVE' }))).code).toBe('TENANT_FORBIDDEN');
    // a doctor with no assignment at KTM has no approval there
    expect((await errorOf(() => api.doctor.review({ hospitalId: hid('KTM'), doctorProfileId: 'dp-khadka' }, { decision: 'APPROVE' }))).code).toBe('NOT_FOUND');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor))).code).toBe('FORBIDDEN');
    await loginAs('platform');
    expect((await errorOf(() => api.doctor.review(p, { decision: 'APPROVE' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.hospitalDoctors({ hospitalId: hid('PKR') }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.getProfile({ doctorProfileId: 'dp-khadka' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor))).code).toBe('FORBIDDEN');
  });

  it('a head works only in own departments and hospital', async () => {
    await loginAs('ktm.head.cardio');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('KTM', 'Pediatrics') }, newDoctor))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('LTP', 'Dermatology') }, newDoctor))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: 'nope' }, newDoctor))).code).toBe('NOT_FOUND');
    // not a doctor of this head's departments
    expect((await errorOf(() => api.doctor.submit({ hospitalId: hid('KTM'), doctorProfileId: 'dp-gurung' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.submit({ hospitalId: hid('PKR'), doctorProfileId: 'dp-khadka' }))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.doctor.updateProfile({ doctorProfileId: 'dp-gurung' }, { name: 'x', licenseNumber: '1', qualifications: 'x' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.upsertAssignment({ departmentId: did('KTM', 'Pediatrics'), doctorProfileId: 'dp-gurung' }, assignmentBody))).code).toBe('FORBIDDEN');
  });

  it('validates the create request and refuses a duplicate license number, pointing to link', async () => {
    await loginAs('ktm.head.cardio');
    const cardio = did('KTM', 'Cardiology');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: cardio }, { name: '', licenseNumber: '', qualifications: '' }))).code).toBe('VALIDATION');
    const dup = await errorOf(() => api.doctor.createProfile({ departmentId: cardio }, { ...newDoctor, licenseNumber: ' 7421 ' }));
    expect(dup.code).toBe('VALIDATION');
    expect(dup.message.toLowerCase()).toContain('link');
    expect(loadDb().doctorProfiles.filter((p) => p.licenseNumber === '7421')).toHaveLength(1);
  });
});

describe('re-approval', () => {
  it('changing licenseNumber, name, qualifications or photo sends every hospital\'s approval back to PENDING', async () => {
    await loginAs('ktm.head.gm');
    const base = { name: 'Dr. Sunita Adhikari', licenseNumber: '6310', qualifications: 'MBBS, MD (General Practice)', specialty: 'General Physician' };
    const params = { doctorProfileId: 'dp-adhikari' };
    // a specialty change keeps both approvals
    await api.doctor.updateProfile(params, { ...base, specialty: 'Family doctor' });
    expect([approval('dp-adhikari', 'KTM')!.status, approval('dp-adhikari', 'LTP')!.status]).toEqual(['APPROVED', 'APPROVED']);
    await api.doctor.updateProfile(params, { ...base, licenseNumber: '6311' });
    expect([approval('dp-adhikari', 'KTM')!.status, approval('dp-adhikari', 'LTP')!.status]).toEqual(['PENDING', 'PENDING']);
    for (const change of [{ name: 'Dr. S. Adhikari' }, { qualifications: 'MBBS' }, { photoUrl: 'https://x/y.jpg' }]) {
      await loginAs('ktm.admin');
      await api.doctor.review({ hospitalId: hid('KTM'), doctorProfileId: 'dp-adhikari' }, { decision: 'APPROVE' });
      await loginAs('ktm.head.gm');
      const cur = profile('dp-adhikari');
      await api.doctor.updateProfile(params, { name: cur.name, licenseNumber: cur.licenseNumber, qualifications: cur.qualifications, photoUrl: cur.photoUrl, ...change });
      expect(approval('dp-adhikari', 'KTM')!.status).toBe('PENDING');
    }
  });

  it('changing the fee or schedule of the assignment leaves the doctor APPROVED', async () => {
    await loginAs('ktm.head.cardio');
    const cardio = did('KTM', 'Cardiology');
    const a = await api.doctor.upsertAssignment({ departmentId: cardio, doctorProfileId: 'dp-shrestha' }, { ...assignmentBody, feePaisa: 200000, mode: 'TOKEN', schedule: { days: [{ weekday: 'MONDAY', sessions: [{ start: '09:00', end: '12:00', tokenLimit: 30 }] }] } });
    expect(a).toMatchObject({ feePaisa: 200000, mode: 'TOKEN', active: true, departmentId: cardio, hospitalId: hid('KTM') });
    expect(approval('dp-shrestha', 'KTM')!.status).toBe('APPROVED');
    expect(loadDb().assignments.filter((x) => x.doctorProfileId === 'dp-shrestha')).toHaveLength(1);
    expect((await api.doctor.upsertAssignment({ departmentId: cardio, doctorProfileId: 'dp-shrestha' }, { ...assignmentBody, active: false })).active).toBe(false);
    expect(loadDb().auditLogs.some((x) => x.entity === 'DoctorAssignment')).toBe(true);
  });

  it('validates assignments', async () => {
    await loginAs('ktm.head.cardio');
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
    await loginAs('ktm.head.cardio');
    expect((await api.doctor.findByLicense({ licenseNumber: '12980' })).id).toBe('dp-khadka');
    expect((await api.doctor.findByLicense({ licenseNumber: '7421' })).id).toBe('dp-shrestha');
    expect((await errorOf(() => api.doctor.findByLicense({ licenseNumber: '99999' }))).code).toBe('NOT_FOUND');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.doctor.findByLicense({ licenseNumber: '7421' }))).code).toBe('FORBIDDEN');
  });

  it('linking within the same hospital reuses the hospital approval and creates no second profile', async () => {
    await loginAs('ktm.head.peds');
    const before = loadDb().doctorProfiles.length;
    const found = await api.doctor.findByLicense({ licenseNumber: '7421' });
    const linked = await api.doctor.linkExisting({ departmentId: did('KTM', 'Pediatrics') }, { doctorProfileId: found.id });
    expect(linked.profile.id).toBe('dp-shrestha');
    expect(linked.approval.status).toBe('APPROVED');
    expect(linked.assignment).toMatchObject({ departmentId: did('KTM', 'Pediatrics'), active: false });
    expect(loadDb().doctorProfiles).toHaveLength(before);
    expect(loadDb().assignments.filter((a) => a.doctorProfileId === 'dp-shrestha')).toHaveLength(2);
    expect(loadDb().doctorApprovals.filter((a) => a.doctorProfileId === 'dp-shrestha')).toHaveLength(1);
    expect((await errorOf(() => api.doctor.linkExisting({ departmentId: did('KTM', 'Pediatrics') }, { doctorProfileId: 'dp-shrestha' }))).code).toBe('VALIDATION');
    const list = await api.doctor.listForDepartment({ departmentId: did('KTM', 'Pediatrics') });
    expect(list.map((x) => x.profile.id)).toContain('dp-shrestha');
  });

  it('linking at another hospital starts a DRAFT approval there that its own client admin approves', async () => {
    const id = await approvedNewDoctor();
    await loginAs('ltp.head.derma');
    const linked = await api.doctor.linkExisting({ departmentId: did('LTP', 'Dermatology') }, { doctorProfileId: id });
    expect(linked.assignment.hospitalId).toBe(hid('LTP'));
    expect(linked.approval).toMatchObject({ hospitalId: hid('LTP'), status: 'DRAFT' });
    expect(approval(id, 'KTM')!.status).toBe('APPROVED');
    await api.doctor.submit({ hospitalId: hid('LTP'), doctorProfileId: id });
    await loginAs('ltp.admin');
    expect((await api.doctor.review({ hospitalId: hid('LTP'), doctorProfileId: id }, { decision: 'APPROVE' })).status).toBe('APPROVED');
  });

  it('a pending or rejected doctor from elsewhere can be linked too; unknown ids are NOT_FOUND', async () => {
    await loginAs('ktm.head.cardio');
    expect((await api.doctor.linkExisting({ departmentId: did('KTM', 'Cardiology') }, { doctorProfileId: 'dp-neupane' })).approval.status).toBe('DRAFT');
    expect((await errorOf(() => api.doctor.linkExisting({ departmentId: did('KTM', 'Cardiology') }, { doctorProfileId: 'dp-nobody' }))).code).toBe('NOT_FOUND');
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

  it('a head adds and removes leave at the hospital; duplicates and strangers fail', async () => {
    await loginAs('ktm.head.cardio');
    const params = { hospitalId: hid('KTM'), doctorProfileId: 'dp-shrestha' };
    const leave = await api.doctor.addLeave(params, { date: '2026-12-09', reason: 'Conference' });
    expect(leave).toMatchObject({ doctorProfileId: 'dp-shrestha', hospitalId: hid('KTM'), date: '2026-12-09' });
    expect((await errorOf(() => api.doctor.addLeave(params, { date: '2026-12-09', reason: 'again' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.addLeave(params, { date: 'soon', reason: 'x' }))).code).toBe('VALIDATION');
    expect((await api.doctor.listLeaves({ doctorProfileId: 'dp-shrestha' })).map((l) => l.id)).toEqual([leave.id]);
    // a head of another department cannot touch this doctor's leave
    await loginAs('ktm.head.peds');
    expect((await errorOf(() => api.doctor.addLeave(params, { date: '2026-12-10', reason: 'x' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.removeLeave({ leaveId: leave.id }))).code).toBe('FORBIDDEN');
    await loginAs('ltp.head.derma');
    expect((await errorOf(() => api.doctor.removeLeave({ leaveId: leave.id }))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.doctor.addLeave(params, { date: '2026-12-10', reason: 'x' }))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.head.cardio');
    expect(await api.doctor.removeLeave({ leaveId: leave.id })).toEqual({ ok: true });
    expect(await api.doctor.listLeaves({ doctorProfileId: 'dp-shrestha' })).toEqual([]);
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

  it('the platform admin edits any profile; an identity change sends approved hospitals back to PENDING', async () => {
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
