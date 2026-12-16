import { beforeEach, describe, expect, it } from 'vitest';
import { api, setAuthToken } from '../../api/client';
import { registerHandlers } from '../router';
import { defineHandler } from '../ctx';
import { loadDb, withDb } from '../db';
import { DEMO_ACCOUNTS } from '../seed';
import { errorOf, loginAs, setupMock } from '../testing';

beforeEach(setupMock);

describe('auth.staffLogin', () => {
  it('logs in with password and registered device and returns memberships', async () => {
    const s = await loginAs('ktm.head.cardio');
    expect(s.token.length).toBeGreaterThan(16);
    expect(s.user.kind).toBe('STAFF');
    expect(s.memberships).toHaveLength(1);
    expect(s.memberships[0].positions).toEqual(['DEPT_HEAD']);
    expect(s.memberships[0].headOfDepartmentIds).toHaveLength(1);
    expect(s.activeHospitalId).toBe(s.memberships[0].hospitalId);
    expect(JSON.stringify(s)).not.toContain('demo123');
    expect(JSON.stringify(s)).not.toContain('password');
  });

  it('is case-insensitive on the email', async () => {
    const s = await loginAs('KTM.Admin@Karuna.TEST');
    expect(s.memberships[0].positions).toContain('CLIENT_ADMIN');
  });

  it('logs the platform admin in from this browser', async () => {
    const s = await loginAs('platform');
    expect(s.user.globalPositions).toEqual(['PLATFORM_ADMIN']);
    expect(s.memberships).toEqual([]);
  });

  it('wrong password and unknown user are 401 UNAUTHENTICATED', async () => {
    const dev = (await import('../db')).getDeviceId();
    const a = await errorOf(() => api.auth.staffLogin({ email: 'ktm.admin@karuna.test', password: 'nope', deviceId: dev }));
    expect([a.status, a.code]).toEqual([401, 'UNAUTHENTICATED']);
    const b = await errorOf(() => api.auth.staffLogin({ email: 'ghost@karuna.test', password: 'demo123', deviceId: dev }));
    expect([b.status, b.code]).toEqual([401, 'UNAUTHENTICATED']);
  });

  it('missing fields are VALIDATION with fieldErrors', async () => {
    const e = (await errorOf(() => api.auth.staffLogin({ email: '', password: '', deviceId: '' }))) as { code: string; fieldErrors?: Record<string, string> };
    expect(e.code).toBe('VALIDATION');
    expect(Object.keys(e.fieldErrors ?? {}).sort()).toEqual(['deviceId', 'email', 'password']);
  });

  it('refuses an unregistered device with DEVICE_NOT_REGISTERED and keeps an audit row', async () => {
    const e = await errorOf(() => api.auth.staffLogin({ email: 'ktm.admin@karuna.test', password: 'demo123', deviceId: 'dev-stranger' }));
    expect([e.status, e.code]).toEqual([403, 'DEVICE_NOT_REGISTERED']);
    const rows = loadDb().auditLogs.filter((a) => a.action === 'LOGIN_REFUSED');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ deviceId: 'dev-stranger', entity: 'Device' });
    expect(rows[0].userId).toBe(loadDb().users.find((u) => u.email === 'ktm.admin@karuna.test')!.id);
    expect(loadDb().sessions).toHaveLength(0);
  });

  it('refuses the platform admin on an unregistered device too', async () => {
    const e = await errorOf(() => api.auth.staffLogin({ email: 'platform@karuna.test', password: 'demo123', deviceId: 'dev-stranger' }));
    expect(e.code).toBe('DEVICE_NOT_REGISTERED');
  });

  it('does not reveal device state for a wrong password and writes no audit row', async () => {
    await errorOf(() => api.auth.staffLogin({ email: 'ktm.admin@karuna.test', password: 'bad', deviceId: 'dev-stranger' }));
    expect(loadDb().auditLogs.filter((a) => a.action === 'LOGIN_REFUSED')).toHaveLength(0);
  });

  it('refuses a blocked device with DEVICE_BLOCKED and audits it', async () => {
    withDb((db) => {
      for (const d of db.devices) d.status = 'BLOCKED';
    });
    const dev = (await import('../db')).getDeviceId();
    const e = await errorOf(() => api.auth.staffLogin({ email: 'ktm.admin@karuna.test', password: 'demo123', deviceId: dev }));
    expect([e.status, e.code]).toEqual([403, 'DEVICE_BLOCKED']);
    expect(loadDb().auditLogs.some((a) => a.action === 'LOGIN_REFUSED' && a.deviceId === dev)).toBe(true);
  });

  it('treats a retired device as not registered', async () => {
    withDb((db) => {
      for (const d of db.devices) d.status = 'RETIRED';
    });
    const dev = (await import('../db')).getDeviceId();
    const e = await errorOf(() => api.auth.staffLogin({ email: 'ktm.admin@karuna.test', password: 'demo123', deviceId: dev }));
    expect(e.code).toBe('DEVICE_NOT_REGISTERED');
  });

  it('refuses inactive staff', async () => {
    withDb((db) => {
      db.users.find((u) => u.email === 'ktm.admin@karuna.test')!.active = false;
    });
    const dev = (await import('../db')).getDeviceId();
    const e = await errorOf(() => api.auth.staffLogin({ email: 'ktm.admin@karuna.test', password: 'demo123', deviceId: dev }));
    expect(e.status).toBe(403);
  });

  it('a doctor at two hospitals gets both memberships', async () => {
    const s = await loginAs('dr.adhikari');
    expect(s.memberships).toHaveLength(2);
    expect(s.memberships.every((m) => m.doctorProfileId)).toBe(true);
  });

  it('every demo account can log in (staff) from this browser', async () => {
    for (const a of DEMO_ACCOUNTS.filter((x) => x.kind === 'STAFF')) {
      const s = await loginAs(a.email!);
      expect(s.user.id).toBeTruthy();
    }
  });
});

describe('patient OTP', () => {
  it('logs in with 123456 from any device and creates the account once', async () => {
    const sent = await api.auth.patientRequestOtp({ phone: '9801234567' });
    expect(sent.phone).toBe('9801234567');
    const s = await api.auth.patientVerifyOtp({ phone: '9801234567', otp: '123456' });
    expect(s.user.kind).toBe('PATIENT');
    expect(s.user.globalPositions).toEqual(['PATIENT']);
    expect(s.memberships).toEqual([]);
    expect(loadDb().patients.find((p) => p.phone === '9801234567')?.id).toBe(s.user.id);
    const again = await api.auth.patientVerifyOtp({ phone: '9801234567', otp: '123456' });
    expect(again.user.id).toBe(s.user.id);
    expect(again.token).not.toBe(s.token);
    expect(loadDb().patients.filter((p) => p.phone === '9801234567')).toHaveLength(1);
  });

  it('logs a seeded patient in', async () => {
    const seeded = loadDb().patients[0];
    const s = await api.auth.patientVerifyOtp({ phone: seeded.phone, otp: '123456' });
    expect(s.user.id).toBe(seeded.id);
  });

  it('rejects a wrong OTP and a bad phone', async () => {
    const a = await errorOf(() => api.auth.patientVerifyOtp({ phone: '9801234567', otp: '000000' }));
    expect([a.status, a.code]).toEqual([401, 'UNAUTHENTICATED']);
    const b = await errorOf(() => api.auth.patientRequestOtp({ phone: '12' }));
    expect(b.code).toBe('VALIDATION');
  });
});

describe('auth.me / auth.logout and wrapper', () => {
  it('me returns the session; logout deletes the token', async () => {
    const s = await loginAs('ktm.pharma');
    const me = await api.auth.me();
    expect(me.user.id).toBe(s.user.id);
    expect(me.memberships[0].positions).toEqual(['PHARMACIST']);
    await api.auth.logout();
    expect(loadDb().sessions).toHaveLength(0);
    const e = await errorOf(() => api.auth.me());
    expect([e.status, e.code]).toEqual([401, 'UNAUTHENTICATED']);
  });

  it('an unknown token is 401', async () => {
    setAuthToken('bogus');
    expect((await errorOf(() => api.auth.me())).code).toBe('UNAUTHENTICATED');
  });

  it('uses __karunNow for the clock', async () => {
    globalThis.__karunNow = () => new Date('2030-01-01T00:00:00.000Z');
    await api.auth.patientRequestOtp({ phone: '9801234567' });
    expect(loadDb().otps[0].expiresAt.startsWith('2030-01-01T00:05')).toBe(true);
  });

  it('does not save partial writes when a handler throws, unless it refuses with a commit', async () => {
    registerHandlers({
      'booking.listHospitals': defineHandler((ctx) => {
        ctx.db.hospitals[0].name = 'Partial';
        throw new Error('nope');
      }),
    });
    await errorOf(() => api.booking.listHospitals());
    expect(loadDb().hospitals[0].name).not.toBe('Partial');
  });

  it('enforces endpoint positions: 401 without session, 403 FORBIDDEN, TENANT_FORBIDDEN across hospitals', async () => {
    const ktm = loadDb().hospitals.find((h) => h.code === 'KTM')!;
    const ltp = loadDb().hospitals.find((h) => h.code === 'LTP')!;
    expect((await errorOf(() => api.devices.list({ hospitalId: ktm.id }))).code).toBe('UNAUTHENTICATED');
    await loginAs('ktm.desk1');
    expect((await errorOf(() => api.devices.list({ hospitalId: ktm.id }))).code).toBe('FORBIDDEN');
    await loginAs('ktm.admin');
    expect((await api.devices.list({ hospitalId: ktm.id })).length).toBeGreaterThan(0);
    const e = await errorOf(() => api.devices.list({ hospitalId: ltp.id }));
    expect([e.status, e.code]).toEqual([403, 'TENANT_FORBIDDEN']);
  });

  it('a patient cannot call staff endpoints', async () => {
    const s = await api.auth.patientVerifyOtp({ phone: '9801234567', otp: '123456' });
    setAuthToken(s.token);
    const ktm = loadDb().hospitals[0];
    expect((await errorOf(() => api.devices.list({ hospitalId: ktm.id }))).code).toBe('FORBIDDEN');
  });
});
