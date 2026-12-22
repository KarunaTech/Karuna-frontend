import { beforeEach, describe, expect, it } from 'vitest';
import { api, setAuthToken, setDeviceIdProvider } from '../../api/client';
import { getDeviceId, loadDb, withDb } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';

const ADDR = { country: 'Nepal', state: 'Bagmati Province', district: 'Kathmandu', city: 'Kathmandu', street: 'Ward 1' };

beforeEach(setupMock);

const hid = (code: string) => loadDb().hospitals.find((h) => h.code === code)!.id;
const uid = (username: string) => loadDb().users.find((u) => u.email === `${username}@karuna.test`)!.id;

describe('devices.list / listAll / listAllChangeRequests', () => {
  it('client admin lists own devices, optionally filtered by status', async () => {
    await loginAs('ktm.admin');
    const all = await api.devices.list({ hospitalId: hid('KTM') });
    expect(all).toHaveLength(1);
    expect(all[0].status).toBe('ACTIVE');
    expect(await api.devices.list({ hospitalId: hid('KTM') }, { status: 'BLOCKED' })).toEqual([]);
  });

  it('platform admin lists every device and every request; others cannot', async () => {
    await loginAs('platform');
    const all = await api.devices.listAll();
    expect(new Set(all.map((d) => d.hospitalId)).size).toBe(3);
    expect(await api.devices.listAllChangeRequests()).toEqual([]);
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.devices.listAll())).code).toBe('FORBIDDEN');
    expect((await errorOf(() => api.devices.listAllChangeRequests())).code).toBe('FORBIDDEN');
  });
});

describe('devices.register / block', () => {
  it('platform admin registers a device; the staff member can then log in from it', async () => {
    const stranger = 'dev-new-pc';
    await loginAs('platform');
    const dev = await api.devices.register({ hospitalId: hid('LTP') }, { deviceId: stranger, label: 'Pharmacy PC', userIds: [uid('ltp.pharma')] });
    expect(dev).toMatchObject({ id: stranger, hospitalId: hid('LTP'), status: 'ACTIVE', label: 'Pharmacy PC', userIds: [uid('ltp.pharma')] });
    const s = await loginAs('ltp.pharma', stranger);
    expect(s.activeHospitalId).toBe(hid('LTP'));
    expect((await errorOf(() => loginAs('ltp.admin', stranger))).code).toBe('DEVICE_NOT_REGISTERED');
  });

  it('client admin cannot register', async () => {
    await loginAs('ktm.admin');
    const e = await errorOf(() => api.devices.register({ hospitalId: hid('KTM') }, { deviceId: 'x', label: 'x', userIds: [] }));
    expect(e.code).toBe('FORBIDDEN');
  });

  it('validates the request and the users', async () => {
    await loginAs('platform');
    const a = await errorOf(() => api.devices.register({ hospitalId: hid('KTM') }, { deviceId: '', label: '', userIds: [] }));
    expect(a.code).toBe('VALIDATION');
    const b = await errorOf(() => api.devices.register({ hospitalId: hid('KTM') }, { deviceId: 'd9', label: 'L', userIds: [uid('ltp.admin')] }));
    expect(b.code).toBe('VALIDATION');
    const c = await errorOf(() => api.devices.register({ hospitalId: hid('KTM') }, { deviceId: getDeviceId(), label: 'dup', userIds: [] }));
    expect(c.code).toBe('VALIDATION');
    const d = await errorOf(() => api.devices.register({ hospitalId: 'nope' }, { deviceId: 'd9', label: 'L', userIds: [] }));
    expect(d.code).toBe('NOT_FOUND');
  });

  it('blocking a device refuses later logins with DEVICE_BLOCKED', async () => {
    await loginAs('platform');
    expect((await errorOf(() => api.devices.block({ deviceId: 'ghost' }))).code).toBe('NOT_FOUND');
    const blocked = await api.devices.block({ deviceId: getDeviceId() });
    expect(blocked.status).toBe('BLOCKED');
    const e = await errorOf(() => api.auth.staffLogin({ email: 'ktm.admin@karuna.test', password: 'demo123', deviceId: getDeviceId() }));
    expect(e.code).toBe('DEVICE_BLOCKED');
  });

  it('ends sessions already open on the device when it is blocked', async () => {
    const s = await loginAs('ktm.admin');
    expect((await api.auth.me()).token).toBe(s.token);
    await loginAs('platform');
    await api.devices.block({ deviceId: getDeviceId() });
    setAuthToken(s.token);
    const e = await errorOf(() => api.auth.me());
    expect([e.status, e.code]).toEqual([401, 'UNAUTHENTICATED']);
    expect(loadDb().sessions).toHaveLength(0);
  });

  it('a staff token is bound to its device', async () => {
    const stranger = 'dev-other-pc';
    await loginAs('platform');
    await api.devices.register({ hospitalId: hid('LTP') }, { deviceId: stranger, label: 'PC', userIds: [uid('ltp.pharma')] });
    const s = await loginAs('ltp.pharma', stranger);
    setAuthToken(s.token);
    setDeviceIdProvider(() => stranger);
    expect((await api.auth.me()).user.id).toBe(uid('ltp.pharma'));
    setDeviceIdProvider(getDeviceId);
    expect((await errorOf(() => api.auth.me())).code).toBe('UNAUTHENTICATED');
  });

  it('a block anywhere cannot be bypassed by registering the device elsewhere', async () => {
    await loginAs('platform');
    await api.devices.register({ hospitalId: hid('KTM') }, { deviceId: 'dev-bad', label: 'PC', userIds: [] });
    await api.devices.block({ deviceId: 'dev-bad' });
    await loginAs('platform');
    const e = await errorOf(() => api.devices.register({ hospitalId: hid('LTP') }, { deviceId: 'dev-bad', label: 'PC', userIds: [] }));
    expect([e.status, e.code]).toEqual([403, 'DEVICE_BLOCKED']);
  });

  it('login is refused when the device is blocked at any hospital, even if active at another', async () => {
    withDb((db) => {
      db.devices.find((d) => d.hospitalId === hid('KTM'))!.status = 'BLOCKED';
    });
    const e = await errorOf(() => api.auth.staffLogin({ email: 'ltp.admin@karuna.test', password: 'demo123', deviceId: getDeviceId() }));
    expect(e.code).toBe('DEVICE_BLOCKED');
  });
});

describe('device change requests', () => {
  const body = (userId: string, old: string) => ({ userId, oldDeviceId: old, newDeviceId: 'dev-replacement', newDeviceLabel: 'New desk PC', reason: 'Old PC died' });

  it('admin requests, platform admin approves: old device retired, new registered, user can log in from it', async () => {
    await loginAs('ktm.admin');
    const req = await api.devices.requestChange({ hospitalId: hid('KTM') }, body(uid('ktm.desk1'), getDeviceId()));
    expect(req).toMatchObject({ status: 'PENDING', hospitalId: hid('KTM'), userId: uid('ktm.desk1'), newDeviceId: 'dev-replacement' });
    expect(await api.devices.listChangeRequests({ hospitalId: hid('KTM') }, { status: 'PENDING' })).toHaveLength(1);

    await loginAs('platform');
    expect(await api.devices.listAllChangeRequests({ status: 'PENDING' })).toHaveLength(1);
    const done = await api.devices.reviewChange({ requestId: req.id }, { decision: 'APPROVE', note: 'ok' });
    expect(done.status).toBe('APPROVED');
    expect(done.reviewNote).toBe('ok');

    const devices = await api.devices.list({ hospitalId: hid('KTM') });
    const old = devices.find((d) => d.id === getDeviceId())!;
    expect(old.status).toBe('ACTIVE');
    expect(old.userIds).not.toContain(uid('ktm.desk1'));
    const fresh = devices.find((d) => d.id === 'dev-replacement');
    expect(fresh).toMatchObject({ status: 'ACTIVE', label: 'New desk PC', userIds: [uid('ktm.desk1')] });

    expect((await errorOf(() => loginAs('ktm.desk1'))).code).toBe('DEVICE_NOT_REGISTERED');
    const s = await loginAs('ktm.desk1', 'dev-replacement');
    expect(s.activeHospitalId).toBe(hid('KTM'));
    // everyone else still uses the shared device
    expect((await loginAs('ktm.admin')).activeHospitalId).toBe(hid('KTM'));
    expect((await loginAs('platform')).user.globalPositions).toEqual(['PLATFORM_ADMIN']);
  });

  it('retires the old device once its last user has moved, and ends their sessions', async () => {
    await loginAs('platform');
    await api.devices.register({ hospitalId: hid('LTP') }, { deviceId: 'dev-solo', label: 'Solo PC', userIds: [uid('ltp.pharma')] });
    const solo = await loginAs('ltp.pharma', 'dev-solo');
    await loginAs('ltp.admin');
    const req = await api.devices.requestChange({ hospitalId: hid('LTP') }, { userId: uid('ltp.pharma'), oldDeviceId: 'dev-solo', newDeviceId: 'dev-solo-2', newDeviceLabel: 'New', reason: 'broken' });
    await loginAs('platform');
    await api.devices.reviewChange({ requestId: req.id }, { decision: 'APPROVE' });
    expect((await api.devices.listAll()).find((d) => d.id === 'dev-solo')?.status).toBe('RETIRED');
    expect(loadDb().sessions.some((x) => x.token === solo.token)).toBe(false);
  });

  it('cannot approve a move to a device that is blocked anywhere', async () => {
    await loginAs('ktm.admin');
    const req = await api.devices.requestChange({ hospitalId: hid('KTM') }, { ...body(uid('ktm.desk1'), getDeviceId()), newDeviceId: 'dev-bad' });
    withDb((db) => {
      db.devices.push({ id: 'dev-bad', hospitalId: hid('LTP'), label: 'x', status: 'BLOCKED', registeredAt: new Date().toISOString(), userIds: [] });
    });
    await loginAs('platform');
    const e = await errorOf(() => api.devices.reviewChange({ requestId: req.id }, { decision: 'APPROVE' }));
    expect([e.status, e.code]).toEqual([403, 'DEVICE_BLOCKED']);
    expect((await api.devices.listAllChangeRequests({ status: 'PENDING' }))).toHaveLength(1);
  });

  it('rejecting leaves devices unchanged; a reviewed request cannot be reviewed again', async () => {
    await loginAs('ktm.admin');
    const req = await api.devices.requestChange({ hospitalId: hid('KTM') }, body(uid('ktm.desk1'), getDeviceId()));
    await loginAs('platform');
    const done = await api.devices.reviewChange({ requestId: req.id }, { decision: 'REJECT', note: 'no' });
    expect(done.status).toBe('REJECTED');
    expect((await api.devices.list({ hospitalId: hid('KTM') }))[0].status).toBe('ACTIVE');
    expect((await errorOf(() => api.devices.reviewChange({ requestId: req.id }, { decision: 'APPROVE' }))).code).toBe('VALIDATION');
  });

  it('only the client admin of that hospital may request; the user must be a member and own the old device', async () => {
    await loginAs('ltp.admin');
    expect((await errorOf(() => api.devices.requestChange({ hospitalId: hid('KTM') }, body(uid('ktm.desk1'), getDeviceId())))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.devices.requestChange({ hospitalId: hid('KTM') }, body(uid('ltp.desk1'), getDeviceId())))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.devices.requestChange({ hospitalId: hid('KTM') }, body(uid('ktm.desk1'), 'unknown-device')))).code).toBe('NOT_FOUND');
    expect((await errorOf(() => api.devices.requestChange({ hospitalId: hid('KTM') }, { ...body(uid('ktm.desk1'), getDeviceId()), reason: '' }))).code).toBe('VALIDATION');
    await loginAs('platform');
    expect((await errorOf(() => api.devices.requestChange({ hospitalId: hid('KTM') }, body(uid('ktm.desk1'), getDeviceId())))).code).toBe('FORBIDDEN');
  });

  it('writes audit rows for device changes', async () => {
    await loginAs('platform');
    await api.devices.block({ deviceId: getDeviceId() });
    const rows = loadDb().auditLogs.filter((a) => a.entity === 'Device' && a.action === 'UPDATE');
    expect(rows.length).toBeGreaterThan(0);
  });
});

describe('devices.unblock', () => {
  it('lifts a block (platform only), audits it, and the staff can sign in again', async () => {
    await loginAs('platform');
    await api.devices.register({ hospitalId: hid('KTM') }, { deviceId: 'dev-2', label: 'Second PC', userIds: [uid('ktm.desk1')] });
    await api.devices.block({ deviceId: 'dev-2' });
    expect((await errorOf(() => loginAs('ktm.desk1', 'dev-2'))).code).toBe('DEVICE_BLOCKED');
    const back = await api.devices.unblock({ deviceId: 'dev-2' });
    expect(back.status).toBe('ACTIVE');
    expect((await loginAs('ktm.desk1', 'dev-2')).user.id).toBe(uid('ktm.desk1'));
    expect(loadDb().auditLogs.some((a) => a.action === 'UNBLOCK' && a.entity === 'Device')).toBe(true);
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.devices.unblock({ deviceId: 'dev-2' }))).code).toBe('FORBIDDEN');
    await loginAs('platform');
    expect((await errorOf(() => api.devices.unblock({ deviceId: 'ghost' }))).code).toBe('NOT_FOUND');
  });
});

describe('devices.setUsers', () => {
  it('a client admin adds a new staff login to the existing device, which can then sign in', async () => {
    await loginAs('ktm.admin');
    const h = hid('KTM');
    const made = await api.hospital.createStaff({ hospitalId: h }, { name: 'New Desk', email: 'ktm.new@mail.test', address: ADDR, password: 'demo123', positions: ['RECEPTIONIST'] });
    expect((await errorOf(() => loginAs('ktm.new@mail.test'))).code).toBe('DEVICE_NOT_REGISTERED');
    await loginAs('ktm.admin');
    const [device] = await api.devices.list({ hospitalId: h });
    const next = await api.devices.setUsers({ hospitalId: h, deviceId: device.id }, { userIds: [...device.userIds.filter((u) => u !== uid('platform')), made.staff.id] });
    expect(next.users.find((u) => u.id === made.staff.id)).toMatchObject({ name: 'New Desk', email: 'ktm.new@mail.test' });
    expect(next.userIds).toContain(uid('platform')); // the platform admin stays on the device
    expect(await loginAs('ktm.new@mail.test')).toBeTruthy();
    expect(loadDb().devices).toHaveLength(3); // no new machine
    expect(loadDb().auditLogs.some((a) => a.action === 'UPDATE' && a.entity === 'Device' && a.hospitalId === h)).toBe(true);
  });

  it('removing a user ends their session on the device', async () => {
    const desk = await loginAs('ktm.desk1');
    await loginAs('ktm.admin');
    const h = hid('KTM');
    const [device] = await api.devices.list({ hospitalId: h });
    await api.devices.setUsers({ hospitalId: h, deviceId: device.id }, { userIds: [uid('ktm.admin')] });
    setAuthToken(desk.token);
    expect((await errorOf(() => api.auth.me())).code).toBe('UNAUTHENTICATED');
  });

  it('refuses users of another hospital, other hospitals, inactive devices and unknown devices', async () => {
    await loginAs('ktm.admin');
    const h = hid('KTM');
    const [device] = await api.devices.list({ hospitalId: h });
    expect((await errorOf(() => api.devices.setUsers({ hospitalId: h, deviceId: device.id }, { userIds: [uid('ltp.admin')] }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.devices.setUsers({ hospitalId: h, deviceId: 'ghost' }, { userIds: [] }))).code).toBe('NOT_FOUND');
    expect((await errorOf(() => api.devices.setUsers({ hospitalId: hid('LTP'), deviceId: device.id }, { userIds: [] }))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.desk1');
    expect((await errorOf(() => api.devices.setUsers({ hospitalId: h, deviceId: device.id }, { userIds: [] }))).code).toBe('FORBIDDEN');
    await loginAs('platform');
    await api.devices.register({ hospitalId: h }, { deviceId: 'dev-2', label: 'Second PC', userIds: [] });
    withDb((db) => {
      db.devices.find((d) => d.id === 'dev-2')!.status = 'RETIRED';
    });
    expect((await errorOf(() => api.devices.setUsers({ hospitalId: h, deviceId: 'dev-2' }, { userIds: [] }))).code).toBe('FORBIDDEN');
  });

  it('device and request DTOs carry display names', async () => {
    await loginAs('platform');
    const all = await api.devices.listAll();
    expect(all[0].users.length).toBe(all[0].userIds.length);
    expect(all[0].users.every((u) => u.name.length > 0 && u.id)).toBe(true);
  });
});
