import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENDPOINTS } from './endpoints';
import { ApiError } from './errors';
import { httpTransport } from './http';
import type { ApiRequest } from './transport';

function req(id: string, extra: Partial<ApiRequest> = {}): ApiRequest {
  return { endpoint: ENDPOINTS[id], params: {}, token: null, deviceId: '', ...extra };
}

function stubFetch(status: number, body?: unknown) {
  const fn = vi.fn(async (_url: string, _init: RequestInit) => new Response(body === undefined ? null : JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

const transport = httpTransport('http://h.test', () => 'tok-1', () => 'dev-1');

afterEach(() => vi.unstubAllGlobals());

describe('httpTransport', () => {
  it('builds /api/v1 URLs with path params', async () => {
    const fetchFn = stubFetch(200, []);
    await transport(req('hospital.listDepartments', { params: { hospitalId: 'h1' } }));
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://h.test/api/v1/hospitals/h1/departments');
    expect(init.method).toBe('GET');
  });

  it('sends the bearer token and the device id', async () => {
    const fetchFn = stubFetch(200, {});
    await transport(req('auth.me'));
    const init = fetchFn.mock.calls[0]![1];
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer tok-1');
    expect(headers.get('X-Device-Id')).toBe('dev-1');
  });

  it('omits Authorization without a token', async () => {
    const fetchFn = stubFetch(200, {});
    await httpTransport('http://h.test', () => null, () => 'd')(req('auth.me'));
    const headers = new Headers((fetchFn.mock.calls[0]![1]).headers);
    expect(headers.has('Authorization')).toBe(false);
  });

  it('turns the query object into a query string', async () => {
    const fetchFn = stubFetch(200, { content: [] });
    await transport(req('booking.myAppointments', { query: { page: 0, size: 20, sort: undefined } }));
    expect(fetchFn.mock.calls[0]![0]).toBe('http://h.test/api/v1/me/appointments?page=0&size=20');
  });

  it('sends the body as JSON', async () => {
    const fetchFn = stubFetch(200, {});
    await transport(req('booking.createHold', { body: { assignmentId: 'a' } }));
    const init = fetchFn.mock.calls[0]![1];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"assignmentId":"a"}');
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('maps an error body to ApiError', async () => {
    stubFetch(409, { status: 409, code: 'SLOT_TAKEN', message: 'taken', fieldErrors: { a: 'b' } });
    const err = await transport(req('booking.createHold', { body: {} })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: 'SLOT_TAKEN', message: 'taken', fieldErrors: { a: 'b' } });
  });

  it('maps a non-JSON error to ApiError with INTERNAL', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_url: string) => new Response('boom', { status: 502 })));
    await expect(transport(req('auth.me'))).rejects.toMatchObject({ status: 502, code: 'INTERNAL' });
  });

  it('returns undefined for an empty success body', async () => {
    stubFetch(204);
    await expect(transport(req('booking.releaseHold', { params: { holdId: 'x' } }))).resolves.toBeUndefined();
  });
});
