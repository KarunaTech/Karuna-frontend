// Seed: six patients with completed past visits (appointment, invoice, payment, vitals, note, diagnosis,
// prescription, labs), consents and one pending medicine order.
import type {
  AppointmentDto,
  ClinicalNoteDto,
  ConsentDto,
  DepartmentDto,
  DiagnosisDto,
  DoctorAssignmentDto,
  DoctorProfileDto,
  HospitalDto,
  InvoiceDto,
  InvoiceLineDto,
  LabOrderDto,
  MedicineOrderDto,
  PatientDto,
  PaymentDto,
  PaymentMethod,
  PrescriptionDto,
  VisitDto,
  VitalsDto,
} from '../../dto';
import { instantFromNpt, nptDate } from '../../lib/time';
import type { MockLabTest, MockUser } from '../db';
import { hospitalId, userIdOf } from './org';
import { medicineId } from './pharmacy';
import { profileId } from './doctors';

const KATHMANDU = { country: 'Nepal', state: 'Bagmati Province', district: 'Kathmandu', city: 'Kathmandu' };
const LALITPUR = { country: 'Nepal', state: 'Bagmati Province', district: 'Lalitpur', city: 'Lalitpur' };
const POKHARA = { country: 'Nepal', state: 'Gandaki Province', district: 'Kaski', city: 'Pokhara' };

const PATIENTS: PatientDto[] = [
  { id: 'pt-1', name: 'Ramesh Koirala', phone: '9841100001', dob: '1978-04-12', gender: 'MALE', address: { ...KATHMANDU, street: 'Baneshwor, Ward 10' } },
  { id: 'pt-2', name: 'Sita Devi Magar', phone: '9851100002', dob: '1990-09-21', gender: 'FEMALE', address: { ...LALITPUR, street: 'Jawalakhel, Ward 4' } },
  { id: 'pt-3', name: 'Binita Lama', phone: '9861100003', dob: '1995-01-30', gender: 'FEMALE', address: { ...KATHMANDU, street: 'Boudha, Ward 6' } },
  { id: 'pt-4', name: 'Prakash Dhakal', phone: '9841100004', dob: '1964-11-05', gender: 'MALE', address: { ...POKHARA, street: 'Bagar, Ward 1' } },
  { id: 'pt-5', name: 'Anjali Pandey', phone: '9801100005', dob: '2001-07-18', gender: 'FEMALE' },
  { id: 'pt-6', name: 'Kiran Rana', phone: '9811100006', dob: '2017-02-09', gender: 'MALE' },
];

interface VisitSpec {
  patient: number;
  doctor: string;
  hospital: string;
  daysAgo: number;
  time: string;
  method: PaymentMethod;
  tokenNo?: number;
  note: string;
  /** Later version of the note (notes are never overwritten). */
  noteV2?: string;
  dx: [code: string, text: string][];
  vitals: Omit<VitalsDto, 'visitId' | 'recordedAt'>;
  /** medicine name, dose, frequency, days, qty */
  rx: [string, string, string, number, number][];
  labs?: { tests: string[]; result: string };
  pendingOrder?: boolean;
}

const VISITS: VisitSpec[] = [
  { patient: 1, doctor: 'shrestha', hospital: 'KTM', daysAgo: 12, time: '10:20', method: 'ESEWA',
    note: 'Chest tightness on climbing stairs for two weeks. No rest pain. Family history of hypertension. ECG shows no acute changes.',
    noteV2: 'Addendum: lipid profile reviewed, LDL raised. Advised diet change and daily walking; review in four weeks.',
    dx: [['I20.9', 'Angina pectoris, unspecified']],
    vitals: { bpSys: 148, bpDia: 92, pulse: 84, tempC: 36.8, weightKg: 76, spo2: 97 },
    rx: [['Aspirin', '75 mg', '0-0-1', 30, 30], ['Atorvastatin', '10 mg', '0-0-1', 30, 30]],
    labs: { tests: ['LIPID', 'CBC'], result: 'LDL 162 mg/dL, total cholesterol 238 mg/dL. CBC normal.' } },
  { patient: 1, doctor: 'poudel', hospital: 'KTM', daysAgo: 60, time: '10:00', method: 'CASH', tokenNo: 14,
    note: 'Seasonal cough and sore throat for four days. Afebrile. Chest clear.',
    dx: [['J06.9', 'Acute upper respiratory infection']],
    vitals: { bpSys: 130, bpDia: 84, pulse: 78, tempC: 37.1, weightKg: 77, spo2: 98 },
    rx: [['Paracetamol', '500 mg', '1-1-1', 3, 9], ['Cetirizine', '10 mg', '0-0-1', 5, 5]] },
  { patient: 2, doctor: 'maharjan', hospital: 'LTP', daysAgo: 20, time: '10:40', method: 'KHALTI',
    note: 'Routine antenatal visit at 20 weeks. Fetal movements felt. No bleeding. Fundal height corresponds to dates.',
    dx: [['Z34.0', 'Supervision of normal first pregnancy']],
    vitals: { bpSys: 112, bpDia: 70, pulse: 80, tempC: 36.7, weightKg: 62, spo2: 99 },
    rx: [['Calcium with Vitamin D3', '500 mg', '0-1-0', 30, 30]],
    labs: { tests: ['CBC', 'URINE'], result: 'Haemoglobin 11.2 g/dL. Urine routine normal.' } },
  { patient: 2, doctor: 'adhikari', hospital: 'LTP', daysAgo: 45, time: '14:30', method: 'CASH',
    note: 'Burning micturition and frequency for two days. No fever.',
    dx: [['N30.0', 'Acute cystitis']],
    vitals: { bpSys: 110, bpDia: 72, pulse: 82, tempC: 37.0, weightKg: 60, spo2: 99 },
    rx: [['Ciprofloxacin', '500 mg', '1-0-1', 5, 10]] },
  { patient: 3, doctor: 'tamang', hospital: 'LTP', daysAgo: 9, time: '11:00', method: 'FONEPAY', tokenNo: 7,
    note: 'Itchy red patches on both forearms for three weeks, worse after washing. Likely contact dermatitis.',
    dx: [['L25.9', 'Unspecified contact dermatitis']],
    vitals: { bpSys: 108, bpDia: 68, pulse: 72, tempC: 36.6, weightKg: 54, spo2: 99 },
    rx: [['Hydrocortisone', '1%', '1-0-1', 7, 1], ['Cetirizine', '10 mg', '0-0-1', 7, 7]] },
  { patient: 4, doctor: 'adhikari', hospital: 'KTM', daysAgo: 5, time: '09:40', method: 'ESEWA',
    note: 'Known type 2 diabetes. Increased thirst and fatigue this month. Fasting sugar high on home meter.',
    dx: [['E11.9', 'Type 2 diabetes mellitus without complications']],
    vitals: { bpSys: 142, bpDia: 88, pulse: 76, tempC: 36.8, weightKg: 81, spo2: 97 },
    rx: [['Metformin', '500 mg', '1-0-1', 30, 60], ['Amlodipine', '5 mg', '1-0-0', 30, 30]],
    labs: { tests: ['FBS', 'HBA1C'], result: 'Fasting sugar 168 mg/dL, HbA1c 8.1 %.' }, pendingOrder: true },
  { patient: 4, doctor: 'karki', hospital: 'KTM', daysAgo: 33, time: '09:00', method: 'KHALTI', tokenNo: 3,
    note: 'Follow-up for hypertension. Home readings 140-150 systolic. Occasional headache.',
    dx: [['I10', 'Essential hypertension']],
    vitals: { bpSys: 152, bpDia: 94, pulse: 74, tempC: 36.7, weightKg: 82, spo2: 98 },
    rx: [['Losartan', '50 mg', '1-0-0', 30, 30]] },
  { patient: 4, doctor: 'thapa', hospital: 'PKR', daysAgo: 90, time: '09:30', method: 'CASH',
    note: 'Visited Pokhara on a trip. Knee pain after trekking, no swelling.',
    dx: [['M25.56', 'Pain in knee']],
    vitals: { bpSys: 138, bpDia: 86, pulse: 80, tempC: 36.9, weightKg: 83, spo2: 97 },
    rx: [['Diclofenac', '50 mg', '1-0-1', 5, 10], ['Omeprazole', '20 mg', '1-0-0', 5, 5]] },
  { patient: 5, doctor: 'rai', hospital: 'PKR', daysAgo: 15, time: '13:00', method: 'ESEWA',
    note: 'Blocked nose and ear fullness for one week after a cold. Tympanic membranes intact, mild congestion.',
    dx: [['J30.4', 'Allergic rhinitis, unspecified']],
    vitals: { bpSys: 106, bpDia: 66, pulse: 70, tempC: 36.6, weightKg: 52, spo2: 99 },
    rx: [['Cetirizine', '10 mg', '0-0-1', 10, 10]] },
  { patient: 6, doctor: 'gurung', hospital: 'KTM', daysAgo: 7, time: '10:15', method: 'FONEPAY',
    note: 'Fever for two days and loose stools four times today. Mildly dehydrated, playful.',
    dx: [['A09', 'Gastroenteritis, presumed infectious']],
    vitals: { bpSys: 94, bpDia: 58, pulse: 104, tempC: 38.2, weightKg: 19, spo2: 98 },
    rx: [['ORS', '1 sachet in 1 litre water', 'after each loose stool', 3, 6], ['Zinc sulphate', '20 mg', '1-0-0', 10, 10]] },
  { patient: 6, doctor: 'basnet', hospital: 'PKR', daysAgo: 40, time: '09:00', method: 'CASH', tokenNo: 11,
    note: 'Routine growth check and vaccination review. Weight and height on the 50th percentile.',
    dx: [['Z00.121', 'Routine child health examination with abnormal findings']],
    vitals: { bpSys: 92, bpDia: 56, pulse: 96, tempC: 36.7, weightKg: 18, spo2: 99 },
    rx: [['Vitamin B-complex', 'Standard', '0-1-0', 30, 30]] },
];

export interface PatientSeed {
  patients: PatientDto[];
  users: MockUser[];
  appointments: AppointmentDto[];
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  visits: VisitDto[];
  vitals: VitalsDto[];
  notes: ClinicalNoteDto[];
  diagnoses: DiagnosisDto[];
  prescriptions: PrescriptionDto[];
  labOrders: LabOrderDto[];
  consents: ConsentDto[];
  medicineOrders: MedicineOrderDto[];
}

interface Refs {
  hospitals: HospitalDto[];
  departments: DepartmentDto[];
  profiles: DoctorProfileDto[];
  assignments: DoctorAssignmentDto[];
  labTests: MockLabTest[];
}

const plus = (iso: string, minutes: number) => new Date(new Date(iso).getTime() + minutes * 60000).toISOString();
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function buildPatients(now: Date, refs: Refs): PatientSeed {
  const out: PatientSeed = {
    patients: PATIENTS.map((p) => ({ ...p, ...(p.address ? { address: { ...p.address } } : {}) })),
    users: PATIENTS.map((p) => ({ id: p.id, name: p.name, phone: p.phone, kind: 'PATIENT', globalPositions: ['PATIENT'], active: true })),
    appointments: [], invoices: [], payments: [], visits: [], vitals: [], notes: [], diagnoses: [], prescriptions: [], labOrders: [], consents: [], medicineOrders: [],
  };

  VISITS.forEach((v, idx) => {
    const n = idx + 1;
    const patient = PATIENTS[v.patient - 1];
    const hospital = refs.hospitals.find((h) => h.id === hospitalId(v.hospital))!;
    const assignment = refs.assignments.find((a) => a.doctorProfileId === profileId(v.doctor) && a.hospitalId === hospital.id)!;
    const profile = refs.profiles.find((p) => p.id === assignment.doctorProfileId)!;
    const department = refs.departments.find((d) => d.id === assignment.departmentId)!;
    const session = assignment.schedule.days[0].sessions[0];

    const date = nptDate(new Date(now.getTime() - v.daysAgo * 86400000).toISOString());
    const compact = date.replace(/-/g, '');
    const apptId = `appt-seed-${n}`;
    const invoiceId = `inv-seed-${n}`;
    const visitId = `vis-seed-${n}`;
    const tokenMode = assignment.mode === 'TOKEN';
    const start = instantFromNpt(date, tokenMode ? session.start : v.time);
    const end = tokenMode ? instantFromNpt(date, session.end) : plus(start, session.slotMinutes ?? 15);

    const appt: AppointmentDto = {
      id: apptId,
      ref: `${hospital.code}-${compact}-${pad(n, 4)}`,
      hospitalId: hospital.id,
      departmentId: department.id,
      doctorProfileId: profile.id,
      assignmentId: assignment.id,
      patientId: patient.id,
      start,
      end,
      status: 'COMPLETED',
      source: 'ONLINE',
      invoiceId,
      patientName: patient.name,
      doctorName: profile.name,
      departmentName: department.name,
      hospitalName: hospital.name,
      checkedInAt: plus(start, -10),
    };
    if (tokenMode && v.tokenNo) appt.tokenNo = v.tokenNo;
    out.appointments.push(appt);

    // Visit, vitals, note v1 (and v2), diagnoses, prescription.
    const startedAt = plus(start, tokenMode ? 0 : 5);
    out.visits.push({ id: visitId, appointmentId: apptId, patientId: patient.id, doctorProfileId: profile.id, hospitalId: hospital.id, startedAt, closedAt: plus(startedAt, 18) });
    out.vitals.push({ visitId, ...v.vitals, recordedAt: plus(startedAt, 2) });
    const doctorUser = userIdOf(`dr.${v.doctor}`);
    out.notes.push({ id: `note-seed-${n}-1`, visitId, version: 1, text: v.note, authorId: doctorUser, createdAt: plus(startedAt, 12) });
    if (v.noteV2) out.notes.push({ id: `note-seed-${n}-2`, visitId, version: 2, text: v.noteV2, authorId: doctorUser, createdAt: plus(startedAt, 16) });
    v.dx.forEach(([code, text], i) => out.diagnoses.push({ id: `dx-seed-${n}-${i + 1}`, visitId, code, text }));
    const prescriptionId = `rx-seed-${n}`;
    out.prescriptions.push({
      id: prescriptionId,
      visitId,
      lines: v.rx.map(([name, dose, frequency, days, qty]) => ({ medicineId: medicineId(hospital.code, name), dose, frequency, days, qty })),
    });

    // Invoice: consultation plus lab lines, paid in full.
    const lines: InvoiceLineDto[] = [
      { kind: 'CONSULTATION', refId: apptId, description: `Consultation, ${profile.name}`, qty: 1, unitPaisa: assignment.feePaisa, amountPaisa: assignment.feePaisa },
    ];
    if (v.labs) {
      const labId = `lab-seed-${n}`;
      out.labOrders.push({ id: labId, visitId, tests: v.labs.tests, status: 'RESULTED', resultText: v.labs.result });
      for (const code of v.labs.tests) {
        const test = refs.labTests.find((t) => t.hospitalId === hospital.id && t.code === code)!;
        lines.push({ kind: 'LAB', refId: labId, description: test.name, qty: 1, unitPaisa: test.pricePaisa, amountPaisa: test.pricePaisa });
      }
    }
    const total = lines.reduce((sum, l) => sum + l.amountPaisa, 0);
    const paidAt = plus(start, -2 * 1440);
    out.invoices.push({ id: invoiceId, hospitalId: hospital.id, patientId: patient.id, lines, totalPaisa: total, paidPaisa: total, status: 'PAID', createdAt: paidAt, appointmentId: apptId });
    out.payments.push({
      id: `pay-seed-${n}`,
      invoiceId,
      method: v.method,
      amountPaisa: total,
      status: 'SUCCESS',
      providerRef: v.method === 'CASH' ? undefined : `${v.method.slice(0, 3)}${pad(n * 7919, 8)}`,
      at: paidAt,
    });

    if (v.pendingOrder) {
      out.medicineOrders.push({
        id: `mo-seed-${n}`,
        hospitalId: hospital.id,
        prescriptionId,
        patientId: patient.id,
        lines: out.prescriptions[out.prescriptions.length - 1].lines.map((l) => ({ medicineId: l.medicineId, qty: l.qty })),
        status: 'PENDING',
        createdAt: plus(startedAt, 16),
        patientName: patient.name,
      });
    }
  });

  // Prakash Dhakal let Kathmandu read his Pokhara visit; Sita Devi Magar withdrew Pokhara's access.
  out.consents.push(
    { id: 'consent-seed-1', patientId: 'pt-4', grantedToHospitalId: hospitalId('KTM'), active: true, createdAt: new Date(now.getTime() - 30 * 86400000).toISOString() },
    { id: 'consent-seed-2', patientId: 'pt-2', grantedToHospitalId: hospitalId('PKR'), active: false, createdAt: new Date(now.getTime() - 25 * 86400000).toISOString(), revokedAt: new Date(now.getTime() - 10 * 86400000).toISOString() },
  );
  return out;
}

export const PATIENT_ACCOUNTS = PATIENTS;
