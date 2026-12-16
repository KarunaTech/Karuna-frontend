import type { Position } from '@/dto';

/** Demo logins offered on the sign-in pages in mock mode (password `demo123`; patient OTP `123456`). */
export const DEMO_STAFF: { email: string; position: Position }[] = [
  { email: 'platform@karuna.test', position: 'PLATFORM_ADMIN' },
  { email: 'ktm.admin@karuna.test', position: 'CLIENT_ADMIN' },
  { email: 'ktm.head.cardio@karuna.test', position: 'DEPT_HEAD' },
  { email: 'ktm.desk1@karuna.test', position: 'RECEPTIONIST' },
  { email: 'dr.shrestha@karuna.test', position: 'DOCTOR' },
  { email: 'ktm.pharma@karuna.test', position: 'PHARMACIST' },
];

export const DEMO_PASSWORD = 'demo123';
export const DEMO_PATIENT_PHONE = '9841100001';
