// Mock backend entry point: registers every handler file and gives the API client this browser's device id.
// Pages never import this module; src/api does.
import { setDeviceIdProvider } from '../api/client';
import { authHandlers } from './handlers/auth';
import { deviceHandlers } from './handlers/devices';
import { getDeviceId } from './db';
import { registerHandlers } from './router';

/** Registers all mock handlers (later tasks add their handler files here). */
export function registerMockHandlers(): void {
  registerHandlers({ ...authHandlers, ...deviceHandlers });
}

registerMockHandlers();
setDeviceIdProvider(getDeviceId);

export { DEMO_ACCOUNTS } from './seed';
export type { DemoAccount } from './seed';
export { getDeviceId, resetDb } from './db';
