// Mock backend entry point: registers every handler file and is loaded lazily by src/api/client.ts in mock mode only.
// Pages never import this module; src/api does.
import { adminHandlers } from './handlers/admin';
import { authHandlers } from './handlers/auth';
import { billingHandlers } from './handlers/billing';
import { bookingHandlers } from './handlers/booking';
import { clinicalHandlers } from './handlers/clinical';
import { countryHandlers } from './handlers/countries';
import { planHandlers } from './handlers/plans';
import { deviceHandlers } from './handlers/devices';
import { doctorHandlers } from './handlers/doctor';
import { hospitalHandlers } from './handlers/hospital';
import { partnerHandlers } from './handlers/partners';
import { patientHandlers } from './handlers/patients';
import { pharmacyHandlers } from './handlers/pharmacy';
import { registerHandlers } from './router';

/** Registers all mock handlers (later tasks add their handler files here). */
export function registerMockHandlers(): void {
  registerHandlers({ ...authHandlers, ...deviceHandlers, ...hospitalHandlers, ...doctorHandlers, ...bookingHandlers, ...billingHandlers, ...clinicalHandlers, ...pharmacyHandlers, ...adminHandlers, ...patientHandlers, ...partnerHandlers, ...countryHandlers, ...planHandlers });
}

registerMockHandlers();

export { demoAccounts } from './seed';
export type { DemoAccount } from './seed';
export { getDeviceId, resetDb } from './db';
export { mockTransport } from './router';
