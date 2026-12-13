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

/** Cardiology head creates, submits and the platform admin approves a new doctor; returns the profile id. */
async function approvedNewDoctor(): Promise<string> {
  await loginAs('ktm.head.cardio');
  const created = await api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor);
  await api.doctor.submit({ doctorProfileId: created.profile.id });
  await loginAs('platform');
  await api.doctor.review({ doctorProfileId: created.profile.id }, { decision: 'APPROVE' });
  await loginAs('ktm.head.cardio');
  return created.profile.id;
}

describe('profile flow', () => {
  it('create -> DRAFT with an inactive assignment; submit -> PENDING; reject needs a note; resubmit; approve', async () => {
    await loginAs('ktm.head.cardio');
    const cardio = did('KTM', 'Cardiology');
    const created = await api.doctor.createProfile({ departmentId: cardio }, newDoctor);
    expect(created.profile).toMatchObject({ status: 'DRAFT', licenseNumber: '15001', tier: 'STANDARD' });
    expect(created.assignment).toMatchObject({ doctorProfileId: created.profile.id, hospitalId: hid('KTM'), departmentId: cardio, active: false, feePaisa: 0 });
    const id = created.profile.id;

    expect((await api.doctor.submit({ doctorProfileId: id })).status).toBe('PENDING');
    expect((await errorOf(() => api.doctor.submit({ doctorProfileId: id }))).code).toBe('VALIDATION');

    await loginAs('platform');
    const queue = await api.doctor.pendingQueue();
    expect(queue.map((q) => q.profile.id)).toContain(id);
    expect(queue.map((q) => q.profile.id)).toContain('dp-khadka');
    expect(queue.find((q) => q.profile.id === id)!.assignments).toHaveLength(1);
    expect(queue.every((q) => q.profile.status === 'PENDING')).toBe(true);

    expect((await errorOf(() => api.doctor.review({ doctorProfileId: id }, { decision: 'REJECT' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.review({ doctorProfileId: id }, { decision: 'REJECT', note: '  ' }))).code).toBe('VALIDATION');
    const rejected = await api.doctor.review({ doctorProfileId: id }, { decision: 'REJECT', note: 'Certificate unclear' });
    expect(rejected).toMatchObject({ status: 'REJECTED', reviewNote: 'Certificate unclear' });
    expect((await errorOf(() => api.doctor.review({ doctorProfileId: id }, { decision: 'APPROVE' }))).code).toBe('VALIDATION');

    await loginAs('ktm.head.cardio');
    expect((await api.doctor.submit({ doctorProfileId: id })).status).toBe('PENDING');
    await loginAs('platform');
    const approved = await api.doctor.review({ doctorProfileId: id }, { decision: 'APPROVE' });
    expect(approved.status).toBe('APPROVED');
    expect(approved.reviewNote).toBeUndefined();
    expect((await api.doctor.pendingQueue()).map((q) => q.profile.id)).not.toContain(id);
    const actions = loadDb().auditLogs.filter((a) => a.entity === 'DoctorProfile' && a.entityId === id).map((a) => a.action);
    expect(actions).toEqual(['CREATE', 'SUBMIT', 'REVIEW', 'SUBMIT', 'REVIEW']);
  });

  it('approving the seeded pending doctor alone makes them bookable (the assignment was set up already)', async () => {
    expect(loadDb().assignments.find((a) => a.id === 'as-khadka-1')).toMatchObject({ active: true });
    expect((await api.booking.searchDoctors()).map((r) => r.profile.id)).not.toContain('dp-khadka');
    await loginAs('platform');
    await api.doctor.review({ doctorProfileId: 'dp-khadka' }, { decision: 'APPROVE' });
    expect(loadDb().assignments.find((a) => a.id === 'as-khadka-1')).toMatchObject({ active: true });
    expect((await api.booking.searchDoctors()).map((r) => r.profile.id)).toContain('dp-khadka');
  });

  it('suspends an approved profile and allows reinstating it', async () => {
    await loginAs('platform');
    expect((await errorOf(() => api.doctor.review({ doctorProfileId: 'dp-khadka' }, { decision: 'SUSPEND' }))).code).toBe('VALIDATION');
    const s = await api.doctor.review({ doctorProfileId: 'dp-karki' }, { decision: 'SUSPEND', note: 'Complaint' });
    expect(s).toMatchObject({ status: 'SUSPENDED', reviewNote: 'Complaint' });
    expect((await api.doctor.review({ doctorProfileId: 'dp-karki' }, { decision: 'APPROVE' })).status).toBe('APPROVED');
    expect((await errorOf(() => api.doctor.review({ doctorProfileId: 'dp-karki' }, { decision: 'APPROVE' }))).code).toBe('VALIDATION');
  });

  it('the platform admin lists profiles by status, suspends one and reinstates it from the SUSPENDED list', async () => {
    await loginAs('ktm.head.cardio');
    expect((await errorOf(() => api.doctor.listProfiles({ status: 'APPROVED' }))).code).toBe('FORBIDDEN');
    await loginAs('platform');
    const approved = await api.doctor.listProfiles({ status: 'APPROVED', size: 100 });
    expect(approved.items.every((p) => p.status === 'APPROVED')).toBe(true);
    expect(approved.items.map((p) => p.id)).toContain('dp-shrestha');
    expect((await api.doctor.listProfiles({ q: '7421' })).items.map((p) => p.id)).toEqual(['dp-shrestha']);
    await api.doctor.review({ doctorProfileId: 'dp-shrestha' }, { decision: 'SUSPEND', note: 'Complaint' });
    expect((await api.doctor.listProfiles({ status: 'APPROVED', size: 100 })).items.map((p) => p.id)).not.toContain('dp-shrestha');
    const held = await api.doctor.listProfiles({ status: 'SUSPENDED' });
    expect(held.items.map((p) => p.id)).toEqual(['dp-shrestha']);
    expect(held.items[0].reviewNote).toBe('Complaint');
    expect((await api.doctor.review({ doctorProfileId: 'dp-shrestha' }, { decision: 'APPROVE' })).status).toBe('APPROVED');
    expect((await api.doctor.listProfiles({ status: 'SUSPENDED' })).items).toEqual([]);
  });

  it('only the platform admin reviews, and only heads edit', async () => {
    await loginAs('ktm.head.cardio');
    expect((await errorOf(() => api.doctor.review({ doctorProfileId: 'dp-khadka' }, { decision: 'APPROVE' }))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.pendingQueue())).code).toBe('FORBIDDEN');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor))).code).toBe('FORBIDDEN');
    await loginAs('platform');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('KTM', 'Cardiology') }, newDoctor))).code).toBe('FORBIDDEN');
  });

  it('a head works only in own departments and hospital', async () => {
    await loginAs('ktm.head.cardio');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('KTM', 'Pediatrics') }, newDoctor))).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: did('LTP', 'Dermatology') }, newDoctor))).code).toBe('TENANT_FORBIDDEN');
    expect((await errorOf(() => api.doctor.createProfile({ departmentId: 'nope' }, newDoctor))).code).toBe('NOT_FOUND');
    // not a profile of this head's departments
    expect((await errorOf(() => api.doctor.submit({ doctorProfileId: 'dp-khadka' }))).code).toBe('FORBIDDEN');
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
  it('changing licenseNumber, name, qualifications or photo on an approved profile sends it to PENDING', async () => {
    await loginAs('ktm.head.cardio');
    const base = { name: 'Dr. Rajesh Shrestha', licenseNumber: '7421', qualifications: 'MBBS, MD (Medicine), DM (Cardiology)', specialty: 'Cardiologist' };
    const params = { doctorProfileId: 'dp-shrestha' };
    // same values and a specialty change stay approved
    expect((await api.doctor.updateProfile(params, { ...base, specialty: 'Heart specialist' })).status).toBe('APPROVED');
    expect((await api.doctor.updateProfile(params, { ...base, licenseNumber: '7422' })).status).toBe('PENDING');
    for (const change of [{ name: 'Dr. R. Shrestha' }, { qualifications: 'MBBS' }, { photoUrl: 'https://x/y.jpg' }]) {
      await loginAs('platform');
      await api.doctor.review(params, { decision: 'APPROVE' });
      await loginAs('ktm.head.cardio');
      const cur = profile('dp-shrestha');
      const res = await api.doctor.updateProfile(params, { name: cur.name, licenseNumber: cur.licenseNumber, qualifications: cur.qualifications, photoUrl: cur.photoUrl, ...change });
      expect(res.status).toBe('PENDING');
    }
  });

  it('changing the fee or schedule of the assignment leaves the profile APPROVED', async () => {
    await loginAs('ktm.head.cardio');
    const cardio = did('KTM', 'Cardiology');
    const a = await api.doctor.upsertAssignment({ departmentId: cardio, doctorProfileId: 'dp-shrestha' }, { ...assignmentBody, feePaisa: 200000, mode: 'TOKEN', schedule: { days: [{ weekday: 'MONDAY', sessions: [{ start: '09:00', end: '12:00', tokenLimit: 30 }] }] } });
    expect(a).toMatchObject({ feePaisa: 200000, mode: 'TOKEN', active: true, departmentId: cardio, hospitalId: hid('KTM') });
    expect(profile('dp-shrestha').status).toBe('APPROVED');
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
  it('findByLicense returns a profile of any status and 404 otherwise', async () => {
    await loginAs('ktm.head.cardio');
    expect((await api.doctor.findByLicense({ licenseNumber: '12980' })).status).toBe('PENDING');
    expect((await api.doctor.findByLicense({ licenseNumber: '7421' })).id).toBe('dp-shrestha');
    expect((await errorOf(() => api.doctor.findByLicense({ licenseNumber: '99999' }))).code).toBe('NOT_FOUND');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.doctor.findByLicense({ licenseNumber: '7421' }))).code).toBe('FORBIDDEN');
  });

  it('linkExisting adds an assignment to an approved profile and creates no second profile', async () => {
    await loginAs('ktm.head.peds');
    const before = loadDb().doctorProfiles.length;
    const found = await api.doctor.findByLicense({ licenseNumber: '7421' });
    const linked = await api.doctor.linkExisting({ departmentId: did('KTM', 'Pediatrics') }, { doctorProfileId: found.id });
    expect(linked.profile.id).toBe('dp-shrestha');
    expect(linked.assignment).toMatchObject({ departmentId: did('KTM', 'Pediatrics'), active: false });
    expect(loadDb().doctorProfiles).toHaveLength(before);
    expect(loadDb().assignments.filter((a) => a.doctorProfileId === 'dp-shrestha')).toHaveLength(2);
    expect((await errorOf(() => api.doctor.linkExisting({ departmentId: did('KTM', 'Pediatrics') }, { doctorProfileId: 'dp-shrestha' }))).code).toBe('VALIDATION');
    const list = await api.doctor.listForDepartment({ departmentId: did('KTM', 'Pediatrics') });
    expect(list.map((x) => x.profile.id)).toContain('dp-shrestha');
  });

  it('linking a profile that is not approved fails', async () => {
    await loginAs('ktm.head.cardio');
    const before = loadDb().assignments.length;
    expect((await errorOf(() => api.doctor.linkExisting({ departmentId: did('KTM', 'Cardiology') }, { doctorProfileId: 'dp-khadka' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.linkExisting({ departmentId: did('KTM', 'Cardiology') }, { doctorProfileId: 'dp-neupane' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.doctor.linkExisting({ departmentId: did('KTM', 'Cardiology') }, { doctorProfileId: 'dp-nobody' }))).code).toBe('NOT_FOUND');
    expect(loadDb().assignments).toHaveLength(before);
  });

  it('a new doctor can be linked in another hospital after approval', async () => {
    const id = await approvedNewDoctor();
    await loginAs('ltp.head.derma');
    const linked = await api.doctor.linkExisting({ departmentId: did('LTP', 'Dermatology') }, { doctorProfileId: id });
    expect(linked.assignment.hospitalId).toBe(hid('LTP'));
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
    expect(await api.doctor.listAssignments({ doctorProfileId: 'dp-adhikari' })).toHaveLength(2);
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
