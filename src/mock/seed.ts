// Seed data of the mock backend: Nepal hospitals, staff, doctors, pharmacy and patients, plus (in the full demo
// volume) generated patients and three weeks of activity. Built on first run and again after "Reset demo data".
import { buildPlans, seedSubscription } from './seed/plans';
import type { MockDb } from './db';
import { buildDoctors } from './seed/doctors';
import { buildActivity } from './seed/activity';
import { DEMO_PASSWORD, buildOrg, hospitalCodes } from './seed/org';
import type { DemoAccount } from './seed/org';
import { buildCountryConfigs } from './seed/countries';
import { buildPartnerRequests } from './seed/partners';
import { buildPatients, PATIENT_ACCOUNTS } from './seed/patients';
import { buildPharmacy } from './seed/pharmacy';
import { seedVolume } from './seed/volume';

export type { DemoAccount } from './seed/org';

/** Mock SMS code of every patient login. */
const DEMO_OTP = '123456';

/** Accounts of the current seed volume: staff log in with `demo123`, patients with OTP `123456`. */
export function demoAccounts(): DemoAccount[] {
  return [
    ...buildOrg().demo,
    ...buildDoctors(new Date(0)).demo,
    ...PATIENT_ACCOUNTS.map((p): DemoAccount => ({ kind: 'PATIENT', phone: p.phone, otp: DEMO_OTP, name: p.name, label: 'Patient' })),
  ];
}

export { DEMO_PASSWORD };

/**
 * Builds the whole database. `browserDeviceId` is this browser's id: it is registered as one ACTIVE
 * "Front desk PC" per hospital for all of that hospital's staff, and once more for the platform admin
 * (listed under the first hospital), so every seeded staff account can log in from this browser.
 */
export function buildSeed(now: Date, browserDeviceId: string): MockDb {
  const org = buildOrg();
  const plans = buildPlans(now);
  for (const h of org.hospitals) h.subscription = seedSubscription(h.code, plans, now);
  const doctors = buildDoctors(now);
  const pharmacy = buildPharmacy(now, hospitalCodes());
  const patients = buildPatients(now, {
    hospitals: org.hospitals,
    departments: org.departments,
    profiles: doctors.profiles,
    assignments: doctors.assignments,
    labTests: pharmacy.labTests,
  });

  const memberships = [...org.memberships, ...doctors.memberships];
  const extra = seedVolume() === 'demo'
    ? buildActivity(now, {
      hospitals: org.hospitals,
      departments: org.departments,
      profiles: doctors.profiles,
      approvals: doctors.approvals,
      assignments: doctors.assignments,
      memberships,
      medicines: pharmacy.medicines,
      labTests: pharmacy.labTests,
      existing: patients.appointments,
    })
    : undefined;
  const more = <K extends keyof NonNullable<typeof extra>>(k: K) => (extra ? extra[k] : []) as NonNullable<typeof extra>[K];
  const users = [...org.users, ...doctors.users, ...patients.users, ...more('users')];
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
    leaves: more('leaves'),
    patients: [...patients.patients, ...more('patients')],
    appointments: [...patients.appointments, ...more('appointments')],
    invoices: [...patients.invoices, ...more('invoices')],
    payments: [...patients.payments, ...more('payments')],
    refunds: more('refunds'),
    visits: [...patients.visits, ...more('visits')],
    vitals: [...patients.vitals, ...more('vitals')],
    notes: [...patients.notes, ...more('notes')],
    diagnoses: [...patients.diagnoses, ...more('diagnoses')],
    prescriptions: [...patients.prescriptions, ...more('prescriptions')],
    labOrders: [...patients.labOrders, ...more('labOrders')],
    consents: [...patients.consents, ...more('consents')],
    medicines: pharmacy.medicines,
    batches: pharmacy.batches,
    movements: pharmacy.movements,
    medicineOrders: [...patients.medicineOrders, ...more('medicineOrders')],
    labTests: pharmacy.labTests,
    notifications: more('notifications'),
    auditLogs: more('auditLogs'),
    devices,
    deviceChangeRequests: [],
    partnerRequests: buildPartnerRequests(now, platformIds[0]),
    countryConfigs: buildCountryConfigs(now),
    subscriptionPlans: plans,
    sessions: [],
    holds: [],
    otps: [],
    contactCodes: [],
  };
}

