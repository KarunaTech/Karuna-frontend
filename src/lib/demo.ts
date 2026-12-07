import type { Role } from '@/dto';

/** Demo logins offered on the sign-in pages in mock mode (password `demo123`; patient OTP `123456`). */
export const DEMO_STAFF: { username: string; role: Role }[] = [
  { username: 'platform', role: 'PLATFORM_ADMIN' },
  { username: 'ktm.admin', role: 'HOSPITAL_ADMIN' },
  { username: 'ktm.head.cardio', role: 'DEPT_HEAD' },
  { username: 'ktm.desk1', role: 'RECEPTIONIST' },
  { username: 'dr.shrestha', role: 'DOCTOR' },
  { username: 'ktm.pharma', role: 'PHARMACIST' },
];

export const DEMO_PASSWORD = 'demo123';
export const DEMO_PATIENT_PHONE = '9841100001';
