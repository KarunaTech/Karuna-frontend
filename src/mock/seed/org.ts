// Seed: hospitals, departments, reception desks and the non-doctor staff (all in Nepal).
import type { DepartmentDto, HospitalDto, ReceptionDeskDto } from '../../dto';
import type { MockMembership, MockUser } from '../db';

export const DEMO_PASSWORD = 'demo123';

export interface DemoAccount {
  kind: 'STAFF' | 'PATIENT';
  /** Staff login name. */
  username?: string;
  /** Staff password. */
  password?: string;
  /** Patient mobile number (login with OTP 123456). */
  phone?: string;
  /** Patient OTP. */
  otp?: string;
  name: string;
  /** Short description for the login screen, e.g. "Hospital admin, Kathmandu". */
  label: string;
}

interface OrgSpec {
  code: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  admin: string;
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
    city: 'Kathmandu',
    address: 'Maharajgunj Road, Kathmandu 44600',
    phone: '01-4412345',
    admin: 'Ramesh Pradhan',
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
    city: 'Lalitpur',
    address: 'Lagankhel, Lalitpur 44700',
    phone: '01-5523456',
    admin: 'Sabitri Shakya',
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
    city: 'Pokhara',
    address: 'Lakeside Road, Pokhara 33700',
    phone: '061-465432',
    admin: 'Tika Ram Gautam',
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

export const hospitalId = (code: string) => `hos-${code.toLowerCase()}`;
export const departmentId = (code: string, key: string) => `dep-${code.toLowerCase()}-${key}`;
export const deskId = (code: string, n: number) => `desk-${code.toLowerCase()}-${n}`;
export const userIdOf = (username: string) => `usr-${username.replace(/\./g, '-')}`;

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

  const addStaff = (username: string, name: string, label: string, memberships: Omit<MockMembership, 'userId'>[], globalRoles: MockUser['globalRoles'] = []) => {
    const id = userIdOf(username);
    org.users.push({ id, name, username, password: DEMO_PASSWORD, kind: 'STAFF', globalRoles, active: true });
    for (const m of memberships) org.memberships.push({ userId: id, ...m });
    org.demo.push({ kind: 'STAFF', username, password: DEMO_PASSWORD, name, label });
  };

  addStaff('platform', 'Karun Platform Admin', 'Platform admin', [], ['PLATFORM_ADMIN']);

  for (const o of ORGS) {
    const code = o.code.toLowerCase();
    const hid = hospitalId(o.code);
    org.hospitals.push({
      id: hid,
      code: o.code,
      name: o.name,
      city: o.city,
      address: o.address,
      phone: o.phone,
      active: true,
      settings: { cancelBeforeHours: 4, refundPercent: 80, slotHoldMinutes: 5 },
    });
    const city = o.city;

    addStaff(`${code}.admin`, o.admin, `Hospital admin, ${city}`, [{ hospitalId: hid, roles: ['HOSPITAL_ADMIN'], deskIds: [], headOfDepartmentIds: [] }]);

    for (const d of o.depts) {
      const username = `${code}.head.${d.key}`;
      const did = departmentId(o.code, d.key);
      org.departments.push({ id: did, hospitalId: hid, name: d.name, headUserId: userIdOf(username) });
      addStaff(username, d.head, `Head of ${d.name}, ${city}`, [{ hospitalId: hid, roles: ['DEPT_HEAD'], deskIds: [], headOfDepartmentIds: [did] }]);
    }

    o.desks.forEach((d, i) => {
      org.desks.push({ id: deskId(o.code, i + 1), hospitalId: hid, name: d.name, departmentIds: d.depts.map((k) => departmentId(o.code, k)) });
    });
    o.receptionists.forEach((r, i) => {
      addStaff(`${code}.desk${i + 1}`, r.name, `Receptionist, ${city}`, [
        { hospitalId: hid, roles: ['RECEPTIONIST'], deskIds: r.desks.map((n) => deskId(o.code, n + 1)), headOfDepartmentIds: [] },
      ]);
    });

    addStaff(`${code}.pharma`, o.pharmacist, `Pharmacist, ${city}`, [{ hospitalId: hid, roles: ['PHARMACIST'], deskIds: [], headOfDepartmentIds: [] }]);
  }
  return org;
}

export const HOSPITAL_CODES = ORGS.map((o) => o.code);
