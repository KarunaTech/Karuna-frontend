import { beforeEach, describe, expect, it } from 'vitest';
import { createApi, getAuthToken, setAuthToken, setDeviceIdProvider } from './client';
import { ApiError } from './errors';
import { mockTransport, registerHandlers, resetHandlers, setMockLatency } from '../mock/router';
import type { ApiRequest } from './transport';

const api = createApi(mockTransport);

beforeEach(() => {
  setMockLatency(0);
  resetHandlers();
  setAuthToken(null);
  setDeviceIdProvider(() => '');
});

describe('api client over the mock transport', () => {
  it('resolves a registered handler with path params', async () => {
    let seen: ApiRequest | undefined;
    registerHandlers({
      'hospital.get': (req) => {
        seen = req;
        return { id: req.params.hospitalId };
      },
    });
    await expect(api.hospital.get({ hospitalId: 'h1' })).resolves.toEqual({ id: 'h1' });
    expect(seen?.endpoint.id).toBe('hospital.get');
  });

  it('passes body for writes and query for reads', async () => {
    const calls: ApiRequest[] = [];
    registerHandlers({
      'booking.createHold': (req) => (calls.push(req), {}),
      'booking.myAppointments': (req) => (calls.push(req), {}),
      'hospital.appointHead': (req) => (calls.push(req), {}),
    });
    await api.booking.createHold({ assignmentId: 'a' } as never);
    await api.booking.myAppointments({ page: 1, size: 5 });
    await api.hospital.appointHead({ hospitalId: 'h', departmentId: 'd' }, { userId: 'u' } as never);
    expect(calls[0].body).toEqual({ assignmentId: 'a' });
    expect(calls[1].query).toEqual({ page: 1, size: 5 });
    expect(calls[2].params).toEqual({ hospitalId: 'h', departmentId: 'd' });
    expect(calls[2].body).toEqual({ userId: 'u' });
  });

  it('hands the token and device id to handlers', async () => {
    let seen: ApiRequest | undefined;
    registerHandlers({ 'auth.me': (req) => ((seen = req), {}) });
    setAuthToken('t-1');
    setDeviceIdProvider(() => 'dev-9');
    expect(getAuthToken()).toBe('t-1');
    await api.auth.me();
    expect(seen).toMatchObject({ token: 't-1', deviceId: 'dev-9' });
  });

  it('returns a fresh copy each call', async () => {
    registerHandlers({ 'hospital.list': () => shared });
    const shared = [{ id: 'h1', name: 'A' }];
    const first = (await api.hospital.list()) as unknown as { name: string }[];
    first[0].name = 'changed';
    const second = (await api.hospital.list()) as unknown as { name: string }[];
    expect(second[0].name).toBe('A');
  });

  it('rejects unregistered ids with NOT_IMPLEMENTED 501', async () => {
    const err = await api.hospital.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 501, code: 'NOT_IMPLEMENTED' });
  });

  it('keeps ApiError thrown by handlers and wraps other errors as INTERNAL 500', async () => {
    registerHandlers({
      'hospital.list': () => {
        throw new ApiError(409, 'SLOT_TAKEN', 'taken');
      },
      'hospital.create': () => {
        throw new Error('kaboom');
      },
    });
    await expect(api.hospital.list()).rejects.toMatchObject({ status: 409, code: 'SLOT_TAKEN' });
    const err = await api.hospital.create({} as never).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 500, code: 'INTERNAL', message: 'kaboom' });
  });
});
