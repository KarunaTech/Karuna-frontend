import type { Position } from '@/dto';

/** Demo logins offered on the sign-in pages in mock mode (password `demo123`; patient OTP `123456`). */
export const DEMO_STAFF: { username: string; position: Position }[] = [
  { username: 'platform', position: 'PLATFORM_ADMIN' },
  { username: 'ktm.admin', position: 'CLIENT_ADMIN' },
  { username: 'ktm.head.cardio', position: 'DEPT_HEAD' },
  { username: 'ktm.desk1', position: 'RECEPTIONIST' },
  { username: 'dr.shrestha', position: 'DOCTOR' },
  { username: 'ktm.pharma', position: 'PHARMACIST' },
];

export const DEMO_PASSWORD = 'demo123';
export const DEMO_PATIENT_PHONE = '9841100001';
