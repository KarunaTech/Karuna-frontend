import { describe, expect, it } from 'vitest';
import { api, setAuthToken } from './client';
import { getDeviceId } from '../lib/device';

describe('default api in mock mode', () => {
  it('loads the mock backend lazily and uses this browser device id', async () => {
    setAuthToken(null);
    await expect(api.auth.me()).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    const s = await api.auth.staffLogin({ email: 'platform@karuna.test', password: 'demo123', deviceId: getDeviceId() });
    setAuthToken(s.token);
    expect((await api.auth.me()).user.id).toBe(s.user.id);
    setAuthToken(null);
  });
});
