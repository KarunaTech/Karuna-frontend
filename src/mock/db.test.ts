import { beforeEach, describe, expect, it } from 'vitest';
import { getDeviceId, loadDb, resetDb, saveDb, withDb } from './db';
import { setupMock } from './testing';

beforeEach(setupMock);

describe('seed', () => {
  it('has three hospitals with 3-4 departments each, each with a head who holds DEPT_HEAD there', () => {
    const db = loadDb();
    expect(db.hospitals.map((h) => h.code).sort()).toEqual(['KTM', 'LTP', 'PKR']);
    for (const h of db.hospitals) {
      const deps = db.departments.filter((d) => d.hospitalId === h.id);
      expect(deps.length).toBeGreaterThanOrEqual(3);
      expect(deps.length).toBeLessThanOrEqual(4);
      for (const d of deps) {
        expect(d.headUserId).toBeTruthy();
        const m = db.memberships.find((x) => x.userId === d.headUserId && x.hospitalId === h.id);
        expect(m?.positions).toContain('DEPT_HEAD');
        expect(m?.headOfDepartmentIds).toContain(d.id);
      }
    }
  });

  it('has an approved doctor assigned in two hospitals, 12+ approved doctors, one pending and one rejected', () => {
    const db = loadDb();
    const status = (s: string) => db.doctorProfiles.filter((p) => db.doctorApprovals.some((a) => a.doctorProfileId === p.id && a.status === s));
    const approved = status('APPROVED');
    expect(approved.length).toBeGreaterThanOrEqual(12);
    expect(status('PENDING')).toHaveLength(1);
    expect(status('REJECTED')).toHaveLength(1);
    expect(db.doctorApprovals.find((a) => a.status === 'REJECTED')!.reviewNote).toBeTruthy();
    // every assignment's hospital has an approval for that doctor
    for (const a of db.assignments) expect(db.doctorApprovals.some((x) => x.doctorProfileId === a.doctorProfileId && x.hospitalId === a.hospitalId)).toBe(true);
    const multi = approved.filter((p) => new Set(db.assignments.filter((a) => a.doctorProfileId === p.id).map((a) => a.hospitalId)).size >= 2);
    expect(multi.length).toBeGreaterThanOrEqual(1);
    for (const p of db.doctorProfiles) expect(p.licenseNumber).toMatch(/^\d+$/);
    expect(new Set(db.doctorProfiles.map((p) => p.licenseNumber)).size).toBe(db.doctorProfiles.length);
  });

  it('mixes SLOT and TOKEN assignments with Nepal HH:mm sessions and paisa fees', () => {
    const db = loadDb();
    expect(new Set(db.assignments.map((a) => a.mode))).toEqual(new Set(['SLOT', 'TOKEN']));
    for (const a of db.assignments) {
      expect(Number.isInteger(a.feePaisa)).toBe(true);
      for (const day of a.schedule.days) for (const s of day.sessions) {
        expect(s.start).toMatch(/^\d\d:\d\d$/);
        expect(s.end).toMatch(/^\d\d:\d\d$/);
        if (a.mode === 'SLOT') expect([15, 20]).toContain(s.slotMinutes);
        else expect(s.tokenLimit).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it('has 2 desks per hospital with overlapping departments, a pharmacist per hospital and settings', () => {
    const db = loadDb();
    for (const h of db.hospitals) {
      const desks = db.desks.filter((d) => d.hospitalId === h.id);
      expect(desks).toHaveLength(2);
      const overlap = desks[0].departmentIds.filter((id) => desks[1].departmentIds.includes(id));
      expect(overlap.length).toBeGreaterThanOrEqual(1);
      expect(db.memberships.filter((m) => m.hospitalId === h.id && m.positions.includes('PHARMACIST')).length).toBeGreaterThanOrEqual(1);
      expect(h.settings).toMatchObject({ cancelBeforeHours: 4, refundPercent: 80, slotHoldMinutes: 5 });
      expect(db.labTests.filter((t) => t.hospitalId === h.id).length).toBeGreaterThan(3);
    }
  });

  it('has 25 medicines with batches per hospital, some prescription-only, one expired batch', () => {
    const db = loadDb();
    const today = new Date().toISOString().slice(0, 10);
    for (const h of db.hospitals) {
      const meds = db.medicines.filter((m) => m.hospitalId === h.id);
      expect(meds).toHaveLength(25);
      expect(meds.some((m) => m.prescriptionRequired)).toBe(true);
      expect(meds.some((m) => !m.prescriptionRequired)).toBe(true);
      const batches = db.batches.filter((b) => meds.some((m) => m.id === b.medicineId));
      expect(batches.filter((b) => b.expiry < today)).toHaveLength(1);
      for (const m of meds) expect(batches.some((b) => b.medicineId === m.id)).toBe(true);
    }
  });

  it('has 6 patients whose past visits are complete (appointment, invoice, note v1)', () => {
    const db = loadDb();
    expect(db.patients).toHaveLength(6);
    for (const p of db.patients) {
      const visits = db.visits.filter((v) => v.patientId === p.id);
      expect(visits.length).toBeGreaterThanOrEqual(1);
      for (const v of visits) {
        const appt = db.appointments.find((a) => a.id === v.appointmentId);
        expect(appt?.status).toBe('COMPLETED');
        expect(db.invoices.find((i) => i.id === appt?.invoiceId)?.status).toBe('PAID');
        expect(db.notes.find((n) => n.visitId === v.id && n.version === 1)).toBeTruthy();
        expect(v.closedAt).toBeTruthy();
      }
    }
  });

  it('registers this browser device for every seeded staff member per hospital and the platform admin', () => {
    const db = loadDb();
    const id = getDeviceId();
    for (const h of db.hospitals) {
      const dev = db.devices.find((d) => d.hospitalId === h.id && d.id === id);
      expect(dev?.status).toBe('ACTIVE');
      expect(dev?.label).toBe('Front desk PC');
      const staff = db.memberships.filter((m) => m.hospitalId === h.id).map((m) => m.userId);
      for (const u of staff) expect(dev?.userIds).toContain(u);
    }
    const platform = db.users.find((u) => u.email === 'platform@karuna.test');
    expect(db.devices.some((d) => d.id === id && d.userIds.includes(platform!.id))).toBe(true);
  });
});

describe('storage', () => {
  it('withDb sees writes made by a previous withDb', () => {
    withDb((db) => {
      db.hospitals[0].name = 'Changed name';
    });
    expect(withDb((db) => db.hospitals[0].name)).toBe('Changed name');
    expect(loadDb().hospitals[0].name).toBe('Changed name');
  });

  it('does not save when the callback throws', () => {
    expect(() =>
      withDb((db) => {
        db.hospitals[0].name = 'Half done';
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(loadDb().hospitals[0].name).not.toBe('Half done');
  });

  it('loadDb returns an independent copy; saveDb persists it', () => {
    const a = loadDb();
    a.hospitals[0].name = 'Only in memory';
    expect(loadDb().hospitals[0].name).not.toBe('Only in memory');
    saveDb(a);
    expect(loadDb().hospitals[0].name).toBe('Only in memory');
  });

  it('resetDb reseeds', () => {
    withDb((db) => {
      db.hospitals.length = 0;
    });
    resetDb();
    expect(loadDb().hospitals).toHaveLength(3);
  });

  it('getDeviceId is stable', () => {
    expect(getDeviceId()).toBe(getDeviceId());
    expect(getDeviceId().length).toBeGreaterThan(8);
  });
});
