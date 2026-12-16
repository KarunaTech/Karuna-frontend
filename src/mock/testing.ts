// Helpers for tests of the mock backend (never imported by app code).
import { api, setAuthToken, setDeviceIdProvider } from '../api/client';
import { resetHandlers, setMockLatency } from './router';
import { getDeviceId, loadDb, resetDb } from './db';
import { registerMockHandlers } from './index';
import { setSeedVolume } from './seed/volume';

/** Fresh seeded database, all mock handlers registered, no latency, logged out. */
export function setupMock(): void {
  setSeedVolume('lean');
  setMockLatency(0);
  resetHandlers();
  registerMockHandlers();
  resetDb();
  setAuthToken(null);
  setDeviceIdProvider(getDeviceId);
  globalThis.__karunNow = undefined;
}

/** Logs in a seeded staff user from this browser's registered device and sets the token. `who` is an email, or a seed handle such as `ktm.admin` (= `ktm.admin@karuna.test`). */
export async function loginAs(who: string, deviceId: string = getDeviceId()) {
  const email = who.includes('@') ? who : `${who}@karuna.test`;
  const session = await api.auth.staffLogin({ email, password: 'demo123', deviceId });
  setAuthToken(session.token);
  return session;
}

/** Runs `fn` and returns the ApiError it rejects with (fails if it resolves). */
export async function errorOf(fn: () => Promise<unknown>): Promise<{ status: number; code: string; message: string; fieldErrors?: Record<string, string> }> {
  try {
    await fn();
  } catch (e) {
    return e as { status: number; code: string; message: string; fieldErrors?: Record<string, string> };
  }
  throw new Error('expected the call to fail');
}

export { loadDb };
