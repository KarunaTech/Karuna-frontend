// Seed: hospitals, departments, reception desks and the non-doctor staff (all in Nepal).
import type { AddressDto, DepartmentDto, HospitalDto, HospitalType, ReceptionDeskDto } from '../../dto';
import type { MockMembership, MockUser } from '../db';
import { seedVolume } from './volume';

export const DEMO_PASSWORD = 'demo123';

export interface DemoAccount {
  kind: 'STAFF' | 'PATIENT';
  /** Staff login email. */
  email?: string;
  /** Staff password. */
  password?: string;
  /** Patient mobile number (login with OTP 123456). */
  phone?: string;
  /** Patient OTP. */
  otp?: string;
  name: string;
  /** Short description for the login screen, e.g. "Client admin, Kathmandu". */
  label: string;
}

interface OrgSpec {
  code: string;
  name: string;
  type: HospitalType;
  state: string;
  city: string;
  street: string;
  phone: string;
  admin: string;
  /** Second administrative contact (the client admin is the first). */
  contact2: { name: string; phone: string };
  pharmacist: string;
  depts: { key: string; name: string; head: string }[];
  desks: { name: string; depts: string[] }[];
  /** Receptionists: `<code>.desk1` and `<code>.desk2`; the desks (by index) each one works at. */
  receptionists: { name: string; desks: number[] }[];
}

const ORGS: OrgSpec[] = [
  {
    code: 'KTM',
    name: 'Bagmati Valley Hospital',
    type: 'GENERAL',
    state: 'Bagmati Province',
    city: 'Kathmandu',
    street: 'Maharajgunj Road, Ward 3',
    phone: '01-4412345',
    admin: 'Ramesh Pradhan',
    contact2: { name: 'Anita Shrestha', phone: '9801234501' },
    pharmacist: 'Sushila Dahal',
    depts: [
      { key: 'gm', name: 'General Medicine', head: 'Hari Prasad Sapkota' },
      { key: 'cardio', name: 'Cardiology', head: 'Gopal Prasad Ghimire' },
      { key: 'peds', name: 'Pediatrics', head: 'Laxmi Devkota' },
      { key: 'ortho', name: 'Orthopedics', head: 'Narayan Bhandari' },
    ],
    desks: [
      { name: 'OPD Counter 1', depts: ['gm', 'cardio', 'peds'] },
      { name: 'OPD Counter 2', depts: ['gm', 'peds', 'ortho'] },
    ],
    receptionists: [
      { name: 'Mina Rijal', desks: [0, 1] },
      { name: 'Roshan Karmacharya', desks: [1] },
    ],
  },
  {
    code: 'LTP',
    name: 'Patan Community Hospital',
    type: 'POLYCLINIC',
    state: 'Bagmati Province',
    city: 'Lalitpur',
    street: 'Lagankhel, Ward 5',
    phone: '01-5523456',
    admin: 'Sabitri Shakya',
    contact2: { name: 'Rajan Maharjan', phone: '9801234502' },
    pharmacist: 'Bishnu Maharjan',
    depts: [
      { key: 'gm', name: 'General Medicine', head: 'Dinesh Amatya' },
      { key: 'obgyn', name: 'Gynecology and Obstetrics', head: 'Rachana Tuladhar' },
      { key: 'derma', name: 'Dermatology', head: 'Ujjwal Bajracharya' },
    ],
    desks: [
      { name: 'Main Reception', depts: ['gm', 'obgyn'] },
      { name: 'Specialty Reception', depts: ['gm', 'derma'] },
    ],
    receptionists: [
      { name: 'Pratima Awale', desks: [0] },
      { name: 'Suman Shrestha', desks: [1] },
    ],
  },
  {
    code: 'PKR',
    name: 'Fewa Lake Medical Centre',
    type: 'SPECIALTY',
    state: 'Gandaki Province',
    city: 'Pokhara',
    street: 'Lakeside Road, Ward 6',
    phone: '061-465432',
    admin: 'Tika Ram Gautam',
    contact2: { name: 'Sarita Thapa', phone: '9801234503' },
    pharmacist: 'Parbati Bhusal',
    depts: [
      { key: 'gm', name: 'General Medicine', head: 'Madhav Acharya' },
      { key: 'ent', name: 'ENT', head: 'Kamala Paudel' },
      { key: 'peds', name: 'Pediatrics', head: 'Santosh Sharma' },
    ],
    desks: [
      { name: 'OPD Desk A', depts: ['gm', 'ent'] },
      { name: 'OPD Desk B', depts: ['gm', 'peds'] },
    ],
    receptionists: [
      { name: 'Asmita Gurung', desks: [0, 1] },
      { name: 'Dipesh Adhikari', desks: [1] },
    ],
  },
];

/** Extra hospitals of the full demo data set (not used by unit tests). */
const EXTRA_ORGS: OrgSpec[] = [
  {
    code: 'BRT',
    name: 'Koshi Heart and Kidney Centre',
    type: 'SUPER_SPECIALTY',
    state: 'Koshi Province',
    city: 'Biratnagar',
    street: 'Main Road, Ward 8',
    phone: '021-525252',
    admin: 'Mohan Kumar Yadav',
    contact2: { name: 'Pooja Sah', phone: '9801234504' },
    pharmacist: 'Rekha Chaudhary',
    depts: [
      { key: 'cardio', name: 'Cardiology', head: 'Arjun Koirala' },
      { key: 'neph', name: 'Nephrology', head: 'Sunil Jha' },
      { key: 'gm', name: 'General Medicine', head: 'Mamata Rai' },
    ],
    desks: [
      { name: 'Main OPD', depts: ['cardio', 'neph', 'gm'] },
      { name: 'Dialysis Reception', depts: ['neph'] },
    ],
    receptionists: [
      { name: 'Anil Mandal', desks: [0] },
      { name: 'Sangita Karki', desks: [0, 1] },
    ],
  },
  {
    code: 'CTW',
    name: 'Narayani Mother and Child Hospital',
    type: 'SPECIALTY',
    state: 'Bagmati Province',
    city: 'Bharatpur',
    street: 'Narayangadh Chowk, Ward 4',
    phone: '056-523456',
    admin: 'Kalpana Poudel',
    contact2: { name: 'Ramesh Adhikari', phone: '9801234505' },
    pharmacist: 'Bimala Thapa',
    depts: [
      { key: 'peds', name: 'Pediatrics', head: 'Hem Raj Pandey' },
      { key: 'obgyn', name: 'Gynecology and Obstetrics', head: 'Sarita Gautam' },
      { key: 'gm', name: 'General Medicine', head: 'Keshav Lamichhane' },
    ],
    desks: [
      { name: 'Mother and Child Desk', depts: ['peds', 'obgyn'] },
      { name: 'General OPD', depts: ['gm', 'peds'] },
    ],
    receptionists: [
      { name: 'Nisha Shrestha', desks: [0] },
      { name: 'Bikram Tharu', desks: [1] },
    ],
  },
  {
    code: 'BTL',
    name: 'Butwal City Polyclinic',
    type: 'CLINIC',
    state: 'Lumbini Province',
    city: 'Butwal',
    street: 'Traffic Chowk, Ward 6',
    phone: '071-540540',
    admin: 'Dipendra Bhandari',
    contact2: { name: 'Laxmi Kunwar', phone: '9801234506' },
    pharmacist: 'Manoj Pun',
    depts: [
      { key: 'gm', name: 'General Medicine', head: 'Prabin Khanal' },
      { key: 'dental', name: 'Dental', head: 'Srijana Bhattarai' },
    ],
    desks: [
      { name: 'Front Desk', depts: ['gm', 'dental'] },
    ],
    receptionists: [
      { name: 'Asha Rana', desks: [0] },
      { name: 'Kiran Bista', desks: [0] },
    ],
  },
];

/** Hospitals of the current seed volume. */
const orgs = (): OrgSpec[] => (seedVolume() === 'demo' ? [...ORGS, ...EXTRA_ORGS] : ORGS);

export const hospitalId = (code: string) => `hos-${code.toLowerCase()}`;
export const departmentId = (code: string, key: string) => `dep-${code.toLowerCase()}-${key}`;
export const deskId = (code: string, n: number) => `desk-${code.toLowerCase()}-${n}`;
export const userIdOf = (username: string) => `usr-${username.replace(/\./g, '-')}`;
/** Demo email of a staff login. */
export const emailOf = (username: string) => `${username}@karuna.test`;

/** A demo home address in the city of the hospital with `code` (ward chosen from the username so it is stable). */
export function homeAddressIn(code: string, username: string): AddressDto {
  const o = orgs().find((x) => x.code === code) ?? ORGS[0];
  const ward = ([...username].reduce((n, c) => n + c.charCodeAt(0), 0) % 12) + 1;
  return { country: 'Nepal', state: o.state, city: o.city, street: `Ward ${ward}` };
}

export interface Org {
  hospitals: HospitalDto[];
  departments: DepartmentDto[];
  desks: ReceptionDeskDto[];
  users: MockUser[];
  memberships: MockMembership[];
  demo: DemoAccount[];
}

export function buildOrg(): Org {
  const org: Org = { hospitals: [], departments: [], desks: [], users: [], memberships: [], demo: [] };

  const addStaff = (username: string, name: string, label: string, memberships: Omit<MockMembership, 'userId'>[], globalPositions: MockUser['globalPositions'] = [], code = 'KTM') => {
    const id = userIdOf(username);
    org.users.push({ id, name, password: DEMO_PASSWORD, email: emailOf(username), address: homeAddressIn(code, username), kind: 'STAFF', globalPositions, active: true });
    for (const m of memberships) org.memberships.push({ userId: id, ...m });
    org.demo.push({ kind: 'STAFF', email: emailOf(username), password: DEMO_PASSWORD, name, label });
  };

  addStaff('platform', 'Karuna Platform Admin', 'Platform admin', [], ['PLATFORM_ADMIN']);

  for (const o of orgs()) {
    const code = o.code.toLowerCase();
    const hid = hospitalId(o.code);
    org.hospitals.push({
      id: hid,
      code: o.code,
      name: o.name,
      type: o.type,
      address: { country: 'Nepal', state: o.state, city: o.city, street: o.street },
      phone: o.phone,
      primaryContact: { name: o.admin, phone: o.phone, email: emailOf(`${o.code.toLowerCase()}.admin`) },
      secondaryContact: { name: o.contact2.name, phone: o.contact2.phone, email: `${o.contact2.name.split(' ')[0].toLowerCase()}@${o.code.toLowerCase()}.karuna.test` },
      active: true,
      settings: { cancelBeforeHours: 4, refundPercent: 80, slotHoldMinutes: 5 },
    });
    const city = o.city;

    addStaff(`${code}.admin`, o.admin, `Client admin, ${city}`, [{ hospitalId: hid, positions: ['CLIENT_ADMIN'], deskIds: [], headOfDepartmentIds: [] }], [], o.code);

    for (const d of o.depts) {
      const username = `${code}.head.${d.key}`;
      const did = departmentId(o.code, d.key);
      org.departments.push({ id: did, hospitalId: hid, name: d.name, headUserId: userIdOf(username) });
      addStaff(username, d.head, `Head of ${d.name}, ${city}`, [{ hospitalId: hid, positions: ['DEPT_HEAD'], deskIds: [], headOfDepartmentIds: [did] }], [], o.code);
    }

    o.desks.forEach((d, i) => {
      org.desks.push({ id: deskId(o.code, i + 1), hospitalId: hid, name: d.name, departmentIds: d.depts.map((k) => departmentId(o.code, k)) });
    });
    o.receptionists.forEach((r, i) => {
      addStaff(`${code}.desk${i + 1}`, r.name, `Receptionist, ${city}`, [
        { hospitalId: hid, positions: ['RECEPTIONIST'], deskIds: r.desks.map((n) => deskId(o.code, n + 1)), headOfDepartmentIds: [] },
      ], [], o.code);
    });

    addStaff(`${code}.pharma`, o.pharmacist, `Pharmacist, ${city}`, [{ hospitalId: hid, positions: ['PHARMACIST'], deskIds: [], headOfDepartmentIds: [] }], [], o.code);
  }
  return org;
}

/** Codes of the hospitals of the current seed volume. */
export const hospitalCodes = (): string[] => orgs().map((o) => o.code);
