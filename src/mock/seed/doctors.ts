// Seed: doctor profiles, their assignments (fee, mode, weekly schedule) and doctor logins.
import type { BookingMode, DoctorApprovalDto, DoctorApprovalStatus, DoctorAssignmentDto, DoctorProfileDto, ScheduleSessionDto, Weekday, WeeklyScheduleDto } from '../../dto';
import type { MockMembership, MockUser } from '../db';
import { DEMO_PASSWORD, departmentId, emailOf, homeAddressIn, hospitalId, userIdOf } from './org';
import type { DemoAccount } from './org';
import { seedVolume } from './volume';

const SUN_FRI: Weekday[] = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];
const SUN_THU: Weekday[] = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY'];
const MON_THU: Weekday[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY'];
const MWF: Weekday[] = ['MONDAY', 'WEDNESDAY', 'FRIDAY'];
const STT: Weekday[] = ['SUNDAY', 'TUESDAY', 'THURSDAY'];
const TT: Weekday[] = ['TUESDAY', 'THURSDAY'];

const slot = (start: string, end: string, slotMinutes: number): ScheduleSessionDto => ({ start, end, slotMinutes });
const token = (start: string, end: string, tokenLimit: number): ScheduleSessionDto => ({ start, end, tokenLimit });
const sched = (days: Weekday[], ...sessions: ScheduleSessionDto[]): WeeklyScheduleDto => ({
  days: days.map((weekday) => ({ weekday, sessions: sessions.map((s) => ({ ...s })) })),
});

interface AssignmentSpec {
  hospital: string;
  dept: string;
  feePaisa: number;
  mode: BookingMode;
  schedule: WeeklyScheduleDto;
  /** Overrides the default (active only for approved doctors). */
  active?: boolean;
}

interface DoctorSpec {
  surname: string;
  name: string;
  license: string;
  qualifications: string;
  specialty: string;
  status: DoctorApprovalStatus;
  reviewNote?: string;
  premium?: boolean;
  assignments: AssignmentSpec[];
}

const DOCTORS: DoctorSpec[] = [
  { surname: 'shrestha', name: 'Dr. Rajesh Shrestha', license: '7421', qualifications: 'MBBS, MD (Medicine), DM (Cardiology)', specialty: 'Cardiologist', status: 'APPROVED', premium: true,
    assignments: [{ hospital: 'KTM', dept: 'cardio', feePaisa: 150000, mode: 'SLOT', schedule: sched(MWF, slot('10:00', '13:00', 20), slot('14:00', '16:00', 20)) }] },
  { surname: 'karki', name: 'Dr. Meena Karki', license: '7910', qualifications: 'MBBS, MD (Cardiology)', specialty: 'Cardiologist', status: 'APPROVED',
    assignments: [{ hospital: 'KTM', dept: 'cardio', feePaisa: 120000, mode: 'TOKEN', schedule: sched(STT, token('09:00', '12:00', 25)) }] },
  { surname: 'adhikari', name: 'Dr. Sunita Adhikari', license: '6310', qualifications: 'MBBS, MD (General Practice)', specialty: 'General Physician', status: 'APPROVED',
    assignments: [
      { hospital: 'KTM', dept: 'gm', feePaisa: 60000, mode: 'SLOT', schedule: sched(['SUNDAY', 'MONDAY', 'WEDNESDAY', 'FRIDAY'], slot('09:00', '13:00', 15)) },
      { hospital: 'LTP', dept: 'gm', feePaisa: 50000, mode: 'SLOT', schedule: sched(['MONDAY', 'TUESDAY', 'THURSDAY'], slot('14:00', '17:00', 15)) },
    ] },
  { surname: 'poudel', name: 'Dr. Bikash Poudel', license: '10234', qualifications: 'MBBS, MD (Internal Medicine)', specialty: 'General Physician', status: 'APPROVED',
    assignments: [{ hospital: 'KTM', dept: 'gm', feePaisa: 50000, mode: 'TOKEN', schedule: sched(SUN_FRI, token('10:00', '14:00', 30)) }] },
  { surname: 'bhattarai', name: 'Dr. Prakash Bhattarai', license: '8855', qualifications: 'MBBS, MS (Orthopedics)', specialty: 'Orthopedic Surgeon', status: 'APPROVED',
    assignments: [{ hospital: 'KTM', dept: 'ortho', feePaisa: 100000, mode: 'SLOT', schedule: sched(MWF, slot('11:00', '15:00', 20)) }] },
  { surname: 'gurung', name: 'Dr. Anita Gurung', license: '9102', qualifications: 'MBBS, MD (Pediatrics)', specialty: 'Pediatrician', status: 'APPROVED',
    assignments: [{ hospital: 'KTM', dept: 'peds', feePaisa: 80000, mode: 'SLOT', schedule: sched(SUN_THU, slot('10:00', '13:00', 15)) }] },
  { surname: 'maharjan', name: 'Dr. Sabina Maharjan', license: '8123', qualifications: 'MBBS, MD (Obstetrics and Gynecology)', specialty: 'Gynecologist', status: 'APPROVED',
    assignments: [{ hospital: 'LTP', dept: 'obgyn', feePaisa: 90000, mode: 'SLOT', schedule: sched(STT, slot('10:00', '14:00', 20)) }] },
  { surname: 'tamang', name: 'Dr. Kabita Tamang', license: '11005', qualifications: 'MBBS, MD (Dermatology)', specialty: 'Dermatologist', status: 'APPROVED',
    assignments: [{ hospital: 'LTP', dept: 'derma', feePaisa: 70000, mode: 'TOKEN', schedule: sched(MON_THU, token('11:00', '14:00', 20)) }] },
  { surname: 'joshi', name: 'Dr. Rohan Joshi', license: '9644', qualifications: 'MBBS, MD (General Practice)', specialty: 'General Physician', status: 'APPROVED',
    assignments: [{ hospital: 'LTP', dept: 'gm', feePaisa: 40000, mode: 'TOKEN', schedule: sched(SUN_FRI, token('08:00', '12:00', 30)) }] },
  { surname: 'thapa', name: 'Dr. Deepak Thapa', license: '7788', qualifications: 'MBBS, MD (Internal Medicine)', specialty: 'General Physician', status: 'APPROVED',
    assignments: [{ hospital: 'PKR', dept: 'gm', feePaisa: 50000, mode: 'SLOT', schedule: sched(SUN_FRI, slot('09:00', '13:00', 15)) }] },
  { surname: 'rai', name: 'Dr. Nirmala Rai', license: '8390', qualifications: 'MBBS, MS (Otorhinolaryngology)', specialty: 'ENT Specialist', status: 'APPROVED',
    assignments: [{ hospital: 'PKR', dept: 'ent', feePaisa: 80000, mode: 'SLOT', schedule: sched(['SUNDAY', 'MONDAY', 'WEDNESDAY'], slot('12:00', '16:00', 20)) }] },
  { surname: 'basnet', name: 'Dr. Suraj Basnet', license: '10477', qualifications: 'MBBS, MD (Pediatrics)', specialty: 'Pediatrician', status: 'APPROVED',
    assignments: [{ hospital: 'PKR', dept: 'peds', feePaisa: 75000, mode: 'TOKEN', schedule: sched(SUN_FRI, token('09:00', '12:00', 25)) }] },
  { surname: 'khadka', name: 'Dr. Binod Khadka', license: '12980', qualifications: 'MBBS, MD (General Practice)', specialty: 'General Physician', status: 'PENDING',
    // The head already set the schedule up; approval alone makes the doctor bookable.
    assignments: [{ hospital: 'PKR', dept: 'gm', feePaisa: 50000, mode: 'SLOT', schedule: sched(MON_THU, slot('14:00', '17:00', 15)), active: true }] },
  { surname: 'neupane', name: 'Dr. Gita Neupane', license: '12544', qualifications: 'MBBS, DDV', specialty: 'Dermatologist', status: 'REJECTED',
    reviewNote: 'The license could not be verified. Please attach a clear copy of the certificate and submit again.',
    assignments: [{ hospital: 'LTP', dept: 'derma', feePaisa: 60000, mode: 'SLOT', schedule: sched(MWF, slot('15:00', '17:00', 20)) }] },
];

/** Extra doctors of the full demo data set (not used by unit tests). Two of them work at two hospitals. */
const EXTRA_DOCTORS: DoctorSpec[] = [
  { surname: 'yadav', name: 'Dr. Ravi Shankar Yadav', license: '6021', qualifications: 'MBBS, MD (Medicine), DM (Cardiology)', specialty: 'Cardiologist', status: 'APPROVED', premium: true,
    assignments: [{ hospital: 'BRT', dept: 'cardio', feePaisa: 160000, mode: 'SLOT', schedule: sched(SUN_THU, slot('09:00', '13:00', 20)) }] },
  { surname: 'jha', name: 'Dr. Anjana Jha', license: '7155', qualifications: 'MBBS, MD (Medicine), DM (Nephrology)', specialty: 'Nephrologist', status: 'APPROVED',
    assignments: [{ hospital: 'BRT', dept: 'neph', feePaisa: 140000, mode: 'SLOT', schedule: sched(MWF, slot('10:00', '14:00', 20)) }] },
  { surname: 'sah', name: 'Dr. Manoj Sah', license: '9318', qualifications: 'MBBS, MD (Internal Medicine)', specialty: 'General Physician', status: 'APPROVED',
    assignments: [{ hospital: 'BRT', dept: 'gm', feePaisa: 50000, mode: 'TOKEN', schedule: sched(SUN_FRI, token('09:00', '13:00', 30)) }] },
  { surname: 'chaudhary', name: 'Dr. Priya Chaudhary', license: '11872', qualifications: 'MBBS, MD (Cardiology)', specialty: 'Cardiologist', status: 'APPROVED',
    assignments: [
      { hospital: 'BRT', dept: 'cardio', feePaisa: 120000, mode: 'TOKEN', schedule: sched(['MONDAY', 'WEDNESDAY'], token('14:00', '17:00', 20)) },
      { hospital: 'KTM', dept: 'cardio', feePaisa: 130000, mode: 'SLOT', schedule: sched(['SUNDAY', 'THURSDAY'], slot('14:00', '17:00', 20)) },
    ] },
  { surname: 'pandey', name: 'Dr. Sushil Pandey', license: '8640', qualifications: 'MBBS, MD (Pediatrics)', specialty: 'Pediatrician', status: 'APPROVED',
    assignments: [{ hospital: 'CTW', dept: 'peds', feePaisa: 70000, mode: 'TOKEN', schedule: sched(SUN_FRI, token('09:00', '13:00', 30)) }] },
  { surname: 'lamichhane', name: 'Dr. Sabita Lamichhane', license: '9907', qualifications: 'MBBS, MS (Obstetrics and Gynecology)', specialty: 'Gynecologist', status: 'APPROVED', premium: true,
    assignments: [
      { hospital: 'CTW', dept: 'obgyn', feePaisa: 90000, mode: 'SLOT', schedule: sched(SUN_THU, slot('10:00', '14:00', 20)) },
      { hospital: 'LTP', dept: 'obgyn', feePaisa: 100000, mode: 'SLOT', schedule: sched(['FRIDAY'], slot('10:00', '13:00', 20)) },
    ] },
  { surname: 'ghimire', name: 'Dr. Nabin Ghimire', license: '10690', qualifications: 'MBBS, MD (General Practice)', specialty: 'General Physician', status: 'APPROVED',
    assignments: [{ hospital: 'CTW', dept: 'gm', feePaisa: 45000, mode: 'SLOT', schedule: sched(SUN_FRI, slot('09:00', '12:00', 15)) }] },
  { surname: 'kc', name: 'Dr. Bishal KC', license: '12201', qualifications: 'MBBS, MD (General Practice)', specialty: 'General Physician', status: 'APPROVED',
    assignments: [{ hospital: 'BTL', dept: 'gm', feePaisa: 40000, mode: 'TOKEN', schedule: sched(SUN_FRI, token('08:00', '12:00', 30)) }] },
  { surname: 'bista', name: 'Dr. Aakriti Bista', license: 'D-2310', qualifications: 'BDS, MDS (Conservative Dentistry)', specialty: 'Dentist', status: 'APPROVED',
    assignments: [{ hospital: 'BTL', dept: 'dental', feePaisa: 60000, mode: 'SLOT', schedule: sched(SUN_THU, slot('10:00', '16:00', 30)) }] },
  { surname: 'subedi', name: 'Dr. Ramesh Subedi', license: '8471', qualifications: 'MBBS, MS (Orthopedics)', specialty: 'Orthopedic Surgeon', status: 'APPROVED',
    assignments: [{ hospital: 'KTM', dept: 'ortho', feePaisa: 110000, mode: 'SLOT', schedule: sched(STT, slot('09:00', '12:00', 20)) }] },
  { surname: 'shakya', name: 'Dr. Niraj Shakya', license: '10115', qualifications: 'MBBS, MD (Dermatology)', specialty: 'Dermatologist', status: 'APPROVED',
    assignments: [{ hospital: 'LTP', dept: 'derma', feePaisa: 80000, mode: 'SLOT', schedule: sched(['SUNDAY', 'TUESDAY', 'FRIDAY'], slot('14:00', '17:00', 20)) }] },
  { surname: 'gautam', name: 'Dr. Smriti Gautam', license: '11533', qualifications: 'MBBS, MS (Otorhinolaryngology)', specialty: 'ENT Specialist', status: 'APPROVED',
    assignments: [{ hospital: 'PKR', dept: 'ent', feePaisa: 75000, mode: 'TOKEN', schedule: sched(['TUESDAY', 'THURSDAY', 'FRIDAY'], token('09:00', '12:00', 20)) }] },
  { surname: 'mahato', name: 'Dr. Rupesh Mahato', license: '13090', qualifications: 'MBBS, MD (Nephrology)', specialty: 'Nephrologist', status: 'PENDING',
    assignments: [{ hospital: 'BRT', dept: 'neph', feePaisa: 110000, mode: 'SLOT', schedule: sched(TT, slot('14:00', '17:00', 20)), active: true }] },
  { surname: 'oli', name: 'Dr. Kamal Oli', license: '9550', qualifications: 'MBBS, MD (Pediatrics)', specialty: 'Pediatrician', status: 'SUSPENDED',
    reviewNote: 'Suspended while a patient complaint is reviewed.',
    assignments: [{ hospital: 'CTW', dept: 'peds', feePaisa: 60000, mode: 'SLOT', schedule: sched(MWF, slot('14:00', '17:00', 15)) }] },
];

/** Doctors of the current seed volume. */
const doctorSpecs = (): DoctorSpec[] => (seedVolume() === 'demo' ? [...DOCTORS, ...EXTRA_DOCTORS] : DOCTORS);

export const profileId = (surname: string) => `dp-${surname}`;

export interface Doctors {
  profiles: DoctorProfileDto[];
  approvals: DoctorApprovalDto[];
  assignments: DoctorAssignmentDto[];
  users: MockUser[];
  memberships: MockMembership[];
  demo: DemoAccount[];
}

export function buildDoctors(now: Date): Doctors {
  const out: Doctors = { profiles: [], approvals: [], assignments: [], users: [], memberships: [], demo: [] };
  for (const d of doctorSpecs()) {
    const profile: DoctorProfileDto = {
      id: profileId(d.surname),
      name: d.name,
      licenseNumber: d.license,
      qualifications: d.qualifications,
      specialty: d.specialty,
      tier: d.premium ? 'PREMIUM' : 'STANDARD',
    };
    for (const hosp of [...new Set(d.assignments.map((a) => a.hospital))]) {
      const approval: DoctorApprovalDto = { doctorProfileId: profile.id, hospitalId: hospitalId(hosp), status: d.status };
      if (d.reviewNote) approval.reviewNote = d.reviewNote;
      out.approvals.push(approval);
    }
    if (d.premium) profile.premiumUntil = new Date(now.getTime() + 180 * 86400000).toISOString();
    out.profiles.push(profile);

    d.assignments.forEach((a, i) => {
      out.assignments.push({
        id: `as-${d.surname}-${i + 1}`,
        doctorProfileId: profile.id,
        hospitalId: hospitalId(a.hospital),
        departmentId: departmentId(a.hospital, a.dept),
        feePaisa: a.feePaisa,
        mode: a.mode,
        schedule: a.schedule,
        active: a.active ?? (d.status === 'APPROVED' || d.status === 'SUSPENDED'),
      });
    });

    if (d.status !== 'APPROVED' && d.status !== 'SUSPENDED') continue; // only doctors who have been approved get a login
    const username = `dr.${d.surname}`;
    const id = userIdOf(username);
    out.users.push({ id, name: d.name, password: DEMO_PASSWORD, email: emailOf(username), address: homeAddressIn(d.assignments[0].hospital, username), kind: 'STAFF', globalPositions: [], active: true });
    for (const hosp of [...new Set(d.assignments.map((a) => a.hospital))]) {
      out.memberships.push({ userId: id, hospitalId: hospitalId(hosp), positions: ['DOCTOR'], deskIds: [], headOfDepartmentIds: [], doctorProfileId: profile.id });
    }
    const where = [...new Set(d.assignments.map((a) => a.hospital))].join(' + ');
    out.demo.push({ kind: 'STAFF', email: emailOf(username), password: DEMO_PASSWORD, name: d.name, label: `Doctor, ${d.specialty ?? ''} (${where})` });
  }
  return out;
}
