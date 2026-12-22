// Seed: hospitals, departments, reception desks and the non-doctor staff (all in Nepal).
import type { AddressDto, ContactLanguage, DepartmentDto, HospitalDto, HospitalType, OrganizationProfileDto, OrganizationContactDto, ReceptionDeskDto } from '../../dto';
import { splitName } from '../../lib/contact';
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
/** District and postal code of each demo hospital's city. */
const PLACES: Record<string, { district: string; postalCode: string }> = {
  KTM: { district: 'Kathmandu', postalCode: '44600' },
  LTP: { district: 'Lalitpur', postalCode: '44700' },
  PKR: { district: 'Kaski', postalCode: '33700' },
  BRT: { district: 'Morang', postalCode: '56613' },
  CTW: { district: 'Chitwan', postalCode: '44200' },
  BTL: { district: 'Rupandehi', postalCode: '32907' },
};

/** District of a demo city (for upgrading stored addresses). */
export function seedDistrictOf(city: string): string | undefined {
  const o = orgs().find((x) => x.city.toLowerCase() === city.trim().toLowerCase());
  return o ? PLACES[o.code]?.district : undefined;
}

export function homeAddressIn(code: string, username: string): AddressDto {
  const o = orgs().find((x) => x.code === code) ?? ORGS[0];
  const ward = ([...username].reduce((n, c) => n + c.charCodeAt(0), 0) % 12) + 1;
  return { country: 'Nepal', state: o.state, district: PLACES[o.code]?.district, city: o.city, street: `Ward ${ward}` };
}

export interface Org {
  hospitals: HospitalDto[];
  departments: DepartmentDto[];
  desks: ReceptionDeskDto[];
  users: MockUser[];
  memberships: MockMembership[];
  demo: DemoAccount[];
}

/** Organization profile of each demo hospital (legal name, ownership and identifiers). */
const FEDERAL = 'Ministry of Health and Population (federal)';
const PROVINCIAL = 'Provincial Ministry of Health';
const LOCAL = 'Local level (municipality)';
const PROFILES: Record<string, OrganizationProfileDto> = {
  KTM: { legalName: 'Bagmati Valley Hospital Pvt. Ltd.', ownershipType: 'PRIVATE', website: 'www.bagmativalley.example.com', yearEstablished: 2008,
    registrations: { companyRegistration: '48215/064/065', panNumber: '301456782', healthInstitutionLicense: 'DOHS-HOS-2065-0112', licensingAuthority: FEDERAL } },
  LTP: { legalName: 'Patan Community Health Trust', ownershipType: 'NONPROFIT', yearEstablished: 1996,
    registrations: { companyRegistration: 'SWC-1187/053', panNumber: '300128455', healthInstitutionLicense: 'DOHS-HOS-2053-0047', licensingAuthority: FEDERAL } },
  PKR: { legalName: 'Fewa Lake Medical Centre Pvt. Ltd.', ownershipType: 'PRIVATE', website: 'www.fewalake.example.com', yearEstablished: 2012,
    registrations: { companyRegistration: '92740/069/070', panNumber: '604215873', healthInstitutionLicense: 'GDK-HOS-2069-0021', licensingAuthority: PROVINCIAL } },
  BRT: { legalName: 'Koshi Heart and Kidney Centre', ownershipType: 'PARTNERSHIP', yearEstablished: 2015,
    registrations: { companyRegistration: 'FIRM-KOSHI-2072-311', panNumber: '609874230', healthInstitutionLicense: 'KOSHI-HOS-2072-0009', licensingAuthority: PROVINCIAL } },
  CTW: { legalName: 'Narayani Mother and Child Hospital (Government of Nepal)', ownershipType: 'GOVERNMENT', yearEstablished: 1989,
    registrations: { healthInstitutionLicense: 'BAG-HOS-2046-0003', licensingAuthority: FEDERAL } },
  BTL: { legalName: 'Butwal City Polyclinic (Dr. Dipendra Bhandari)', ownershipType: 'INDIVIDUAL', yearEstablished: 2019,
    registrations: { panNumber: '611230947', healthInstitutionLicense: 'BTL-CL-2076-0154', licensingAuthority: LOCAL } },
};

/** Primary contact details of each demo hospital: designation, mobile, language and when they were verified. */
/** Secondary contacts: designation, language and how far their verification got. */
const CONTACTS2: Record<string, { designation: string; language: ContactLanguage; verifiedAt?: string; emailOnly?: boolean }> = {
  KTM: { designation: 'IT administrator', language: 'en', verifiedAt: '2025-03-03T04:30:00.000Z' },
  LTP: { designation: 'Practice manager', language: 'ne', verifiedAt: '2025-03-05T05:00:00.000Z', emailOnly: true },
  PKR: { designation: 'Hospital administrator', language: 'ne' },
  BRT: { designation: 'IT administrator', language: 'en', verifiedAt: '2025-06-20T06:15:00.000Z' },
  CTW: { designation: 'Practice manager', language: 'ne' },
  BTL: { designation: 'Medical director', language: 'ne', verifiedAt: '2025-10-24T05:45:00.000Z', emailOnly: true },
};

/** The seeded secondary contact of a demo hospital (used to upgrade stored data too). */
export function seedSecondaryContact(code: string, name: string, phone: string, email: string): OrganizationContactDto | undefined {
  const c = CONTACTS2[code];
  if (!c) return undefined;
  const verified = c.verifiedAt ? { status: 'VERIFIED' as const, sentAt: c.verifiedAt, verifiedAt: c.verifiedAt } : { status: 'UNVERIFIED' as const };
  return {
    ...splitName(name), designation: c.designation, email, dialCode: '+977', mobile: phone, preferredLanguage: c.language,
    verification: { email: verified, mobile: c.emailOnly ? { status: 'UNVERIFIED' } : verified },
  };
}

const CONTACTS: Record<string, { designation: string; mobile: string; language: ContactLanguage; verifiedAt: string; mobilePending?: boolean }> = {
  KTM: { designation: 'Hospital director', mobile: '9851012345', language: 'ne', verifiedAt: '2025-03-02T05:10:00.000Z' },
  LTP: { designation: 'Medical director', mobile: '9841023456', language: 'en', verifiedAt: '2025-03-04T06:40:00.000Z' },
  PKR: { designation: 'Owner', mobile: '9856034567', language: 'ne', verifiedAt: '2025-04-11T04:05:00.000Z' },
  BRT: { designation: 'Practice manager', mobile: '9852045678', language: 'ne', verifiedAt: '2025-06-19T09:25:00.000Z' },
  CTW: { designation: 'Hospital director', mobile: '9855056789', language: 'ne', verifiedAt: '2025-08-07T07:45:00.000Z' },
  BTL: { designation: 'Owner', mobile: '9857067890', language: 'ne', verifiedAt: '2025-10-23T08:15:00.000Z', mobilePending: true },
};

/** The seeded primary contact of a demo hospital, or undefined for any other code (used to upgrade stored data). */
export function seedPrimaryContact(code: string, name: string, email: string): OrganizationContactDto | undefined {
  return CONTACTS[code] ? primaryContact(code, name, email) : undefined;
}

function primaryContact(code: string, name: string, email: string): OrganizationContactDto {
  const c = CONTACTS[code];
  const verified = { status: 'VERIFIED' as const, sentAt: c.verifiedAt, verifiedAt: c.verifiedAt };
  return {
    ...splitName(name), designation: c.designation, email, dialCode: '+977', mobile: c.mobile, preferredLanguage: c.language,
    verification: { email: verified, mobile: c.mobilePending ? { status: 'PENDING', sentAt: c.verifiedAt } : verified },
  };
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
      ...PROFILES[o.code],
      address: { country: 'Nepal', state: o.state, district: PLACES[o.code].district, city: o.city, street: o.street, postalCode: PLACES[o.code].postalCode },
      phone: o.phone,
      businessEmail: `info@${o.code.toLowerCase()}.karuna.test`,
      timeZone: 'Asia/Kathmandu',
      primaryContact: primaryContact(o.code, o.admin, emailOf(`${o.code.toLowerCase()}.admin`)),
      secondaryContact: seedSecondaryContact(o.code, o.contact2.name, o.contact2.phone, `${o.contact2.name.split(' ')[0].toLowerCase()}@${o.code.toLowerCase()}.karuna.test`),
      active: true,
      activatedAt: CONTACTS[o.code].verifiedAt,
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
