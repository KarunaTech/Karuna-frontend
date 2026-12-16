// Seed data of the mock backend: Nepal hospitals, staff, doctors, pharmacy and patients.
// Built once on first run (key `karun_db_v1`) and again after "Reset demo data".
import type { MockDb } from './db';
import { buildDoctors } from './seed/doctors';
import { DEMO_PASSWORD, HOSPITAL_CODES, buildOrg } from './seed/org';
import type { DemoAccount } from './seed/org';
import { buildPatients, PATIENT_ACCOUNTS } from './seed/patients';
import { buildPharmacy } from './seed/pharmacy';

export type { DemoAccount } from './seed/org';

/** Mock SMS code of every patient login. */
const DEMO_OTP = '123456';

/** Accounts for the login screen: staff log in with `demo123`, patients with OTP `123456`. */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  ...buildOrg().demo,
  ...buildDoctors(new Date(0)).demo,
  ...PATIENT_ACCOUNTS.map((p): DemoAccount => ({ kind: 'PATIENT', phone: p.phone, otp: DEMO_OTP, name: p.name, label: 'Patient' })),
];

export { DEMO_PASSWORD };

/**
 * Builds the whole database. `browserDeviceId` is this browser's id: it is registered as one ACTIVE
 * "Front desk PC" per hospital for all of that hospital's staff, and once more for the platform admin
 * (listed under the first hospital), so every seeded staff account can log in from this browser.
 */
export function buildSeed(now: Date, browserDeviceId: string): MockDb {
  const org = buildOrg();
  const doctors = buildDoctors(now);
  const pharmacy = buildPharmacy(now, HOSPITAL_CODES);
  const patients = buildPatients(now, {
    hospitals: org.hospitals,
    departments: org.departments,
    profiles: doctors.profiles,
    assignments: doctors.assignments,
    labTests: pharmacy.labTests,
  });

  const memberships = [...org.memberships, ...doctors.memberships];
  const users = [...org.users, ...doctors.users, ...patients.users];
  const registeredAt = now.toISOString();
  const platformIds = org.users.filter((u) => u.globalPositions.includes('PLATFORM_ADMIN')).map((u) => u.id);
  const devices = org.hospitals.map((h, i) => ({
    id: browserDeviceId,
    hospitalId: h.id,
    label: 'Front desk PC',
    status: 'ACTIVE' as const,
    registeredAt,
    userIds: [...new Set([...memberships.filter((m) => m.hospitalId === h.id).map((m) => m.userId), ...(i === 0 ? platformIds : [])])],
  }));

  return {
    hospitals: org.hospitals,
    departments: org.departments,
    desks: org.desks,
    users,
    memberships,
    doctorProfiles: doctors.profiles,
    doctorApprovals: doctors.approvals,
    assignments: doctors.assignments,
    leaves: [],
    patients: patients.patients,
    appointments: patients.appointments,
    invoices: patients.invoices,
    payments: patients.payments,
    refunds: [],
    visits: patients.visits,
    vitals: patients.vitals,
    notes: patients.notes,
    diagnoses: patients.diagnoses,
    prescriptions: patients.prescriptions,
    labOrders: patients.labOrders,
    consents: patients.consents,
    medicines: pharmacy.medicines,
    batches: pharmacy.batches,
    movements: pharmacy.movements,
    medicineOrders: patients.medicineOrders,
    labTests: pharmacy.labTests,
    notifications: [],
    auditLogs: [],
    devices,
    deviceChangeRequests: [],
    sessions: [],
    holds: [],
    otps: [],
  };
}

