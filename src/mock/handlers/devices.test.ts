import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../api/client';
import { getDeviceId, loadDb } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';

beforeEach(setupMock);

const hid = (code: string) => loadDb().hospitals.find((h) => h.code === code)!.id;
const uid = (username: string) => loadDb().users.find((u) => u.username === username)!.id;

describe('devices.list / listAll / listAllChangeRequests', () => {
  it('hospital admin lists own devices, optionally filtered by status', async () => {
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

  it('hospital admin cannot register', async () => {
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
    const blocked = await api.devices.block({ deviceId: getDeviceId() });
    expect(blocked.status).toBe('BLOCKED');
    const e = await errorOf(() => api.auth.staffLogin({ username: 'ktm.admin', password: 'demo123', deviceId: getDeviceId() }));
    expect(e.code).toBe('DEVICE_BLOCKED');
    expect((await errorOf(() => api.devices.block({ deviceId: 'ghost' }))).code).toBe('NOT_FOUND');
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
    expect(devices.find((d) => d.id === getDeviceId())?.status).toBe('RETIRED');
    const fresh = devices.find((d) => d.id === 'dev-replacement');
    expect(fresh).toMatchObject({ status: 'ACTIVE', label: 'New desk PC', userIds: [uid('ktm.desk1')] });

    expect((await errorOf(() => loginAs('ktm.desk1'))).code).toBe('DEVICE_NOT_REGISTERED');
    const s = await loginAs('ktm.desk1', 'dev-replacement');
    expect(s.activeHospitalId).toBe(hid('KTM'));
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

  it('only the hospital admin of that hospital may request; the user must be a member and own the old device', async () => {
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
