// Full demo data set: generated patients and three weeks of hospital activity around "now" (two weeks back, today,
// one week ahead) for every bookable doctor. Deterministic: the same `now` always gives the same data.
// Past days hold completed visits (notes, diagnoses, prescriptions, labs), no-shows and refunded cancellations;
// today holds a live queue; the coming days hold bookings. Unit tests use the small seed instead (see volume.ts).
import type {
  AppointmentDto,
  AppointmentSource,
  AppointmentStatus,
  AuditLogDto,
  ClinicalNoteDto,
  ConsentDto,
  DepartmentDto,
  DiagnosisDto,
  DoctorApprovalDto,
  DoctorAssignmentDto,
  DoctorLeaveDto,
  DoctorProfileDto,
  Gender,
  HospitalDto,
  InvoiceDto,
  InvoiceLineDto,
  LabOrderDto,
  MedicineDto,
  MedicineOrderDto,
  NotificationDto,
  PatientDto,
  PaymentDto,
  PaymentMethod,
  PrescriptionDto,
  RefundDto,
  VisitDto,
  VitalsDto,
} from '../../dto';
import { BRAND } from '../../lib/brand';
import { formatNpr } from '../../lib/money';
import { addDaysNpt, instantFromNpt, nptMinutes, nptToday } from '../../lib/time';
import type { MockLabTest, MockMembership, MockUser } from '../db';
import { sessionsOn } from '../schedule';

/** Small seeded PRNG (mulberry32): same seed, same data. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)],
    chance: (p: number) => next() < p,
    between: (lo: number, hi: number, digits = 0) => Number((lo + next() * (hi - lo)).toFixed(digits)),
  };
}

const FIRST_M = ['Aarav', 'Bibek', 'Dipesh', 'Gopal', 'Hari', 'Ishwor', 'Kiran', 'Laxman', 'Manish', 'Nabin', 'Om', 'Prakash', 'Rajan', 'Sagar', 'Suman', 'Tek', 'Ujjwal', 'Yogesh', 'Bikash', 'Sanjay'];
const FIRST_F = ['Aasha', 'Bimala', 'Deepa', 'Gita', 'Kabita', 'Laxmi', 'Manisha', 'Nirmala', 'Pooja', 'Rina', 'Sabina', 'Sarita', 'Sunita', 'Tara', 'Usha', 'Anjali', 'Puja', 'Srijana', 'Rekha', 'Shanti'];
const LAST = ['Adhikari', 'Bhandari', 'Chaudhary', 'Dahal', 'Gurung', 'Karki', 'Khadka', 'Lama', 'Magar', 'Maharjan', 'Neupane', 'Pandey', 'Poudel', 'Rai', 'Shah', 'Sharma', 'Shrestha', 'Tamang', 'Thapa', 'Yadav', 'Basnet', 'Rijal', 'Koirala', 'Ghimire'];
const STREETS = ['Ward 1', 'Ward 2', 'Ward 3', 'Ward 4', 'Ward 5', 'Ward 6', 'Ward 7', 'Ward 9', 'Ward 10', 'Ward 12'];

type Rx = [medicine: string, dose: string, frequency: string, days: number, qty: number];
interface Case {
  note: string;
  dx: [code: string, text: string];
  rx: Rx[];
  labs?: { tests: string[]; result: string };
}

/** Typical OPD cases by specialty; medicines are from the seeded catalogue. */
const CASES: Record<string, Case[]> = {
  Cardiologist: [
    { note: 'Exertional chest discomfort for a month, relieved by rest. ECG: no acute changes.', dx: ['I20.9', 'Angina pectoris, unspecified'], rx: [['Aspirin', '75 mg', '0-0-1', 30, 30], ['Atorvastatin', '10 mg', '0-0-1', 30, 30]], labs: { tests: ['LIPID'], result: 'LDL 148 mg/dL, HDL 38 mg/dL.' } },
    { note: 'Follow-up of hypertension. Home readings around 150/95. No chest pain.', dx: ['I10', 'Essential hypertension'], rx: [['Amlodipine', '5 mg', '1-0-0', 30, 30]] },
    { note: 'Palpitations on and off for two weeks. Pulse regular now. Advised to cut down tea and coffee.', dx: ['R00.2', 'Palpitations'], rx: [['Losartan', '50 mg', '1-0-0', 30, 30]], labs: { tests: ['TSH', 'CBC'], result: 'TSH 2.1 mIU/L. CBC normal.' } },
  ],
  'General Physician': [
    { note: 'Fever and body ache for three days. Throat congested. No rash.', dx: ['J06.9', 'Acute upper respiratory infection'], rx: [['Paracetamol', '500 mg', '1-1-1', 3, 9], ['Cetirizine', '10 mg', '0-0-1', 5, 5]] },
    { note: 'Burning epigastric pain after meals for two weeks.', dx: ['K29.7', 'Gastritis, unspecified'], rx: [['Pantoprazole', '40 mg', '1-0-0', 14, 14]] },
    { note: 'Known diabetic, sugar not controlled on home meter.', dx: ['E11.9', 'Type 2 diabetes mellitus'], rx: [['Metformin', '500 mg', '1-0-1', 30, 60]], labs: { tests: ['FBS', 'HBA1C'], result: 'Fasting sugar 172 mg/dL, HbA1c 8.4 %.' } },
    { note: 'Loose stools five times since yesterday. Mild dehydration.', dx: ['A09', 'Gastroenteritis, presumed infectious'], rx: [['ORS', '1 sachet in 1 litre water', 'after each loose stool', 3, 6], ['Metronidazole', '400 mg', '1-1-1', 5, 15]] },
  ],
  'Orthopedic Surgeon': [
    { note: 'Low back pain for a week after lifting a load. No leg weakness.', dx: ['M54.5', 'Low back pain'], rx: [['Diclofenac', '50 mg', '1-0-1', 5, 10], ['Omeprazole', '20 mg', '1-0-0', 5, 5]], labs: { tests: ['CXR'], result: 'X-ray: no bony injury.' } },
    { note: 'Right knee pain on climbing stairs, worse in the morning.', dx: ['M17.1', 'Primary osteoarthritis of knee'], rx: [['Ibuprofen', '400 mg', '1-0-1', 7, 14], ['Calcium with Vitamin D3', '500 mg', '0-1-0', 30, 30]] },
  ],
  Pediatrician: [
    { note: 'Cough and runny nose for four days, playful, feeding well.', dx: ['J00', 'Common cold'], rx: [['Paracetamol', '500 mg', 'half tablet 1-1-1', 3, 5]] },
    { note: 'Loose stools and mild fever since yesterday.', dx: ['A09', 'Gastroenteritis, presumed infectious'], rx: [['ORS', '1 sachet in 1 litre water', 'after each loose stool', 3, 6], ['Zinc sulphate', '20 mg', '1-0-0', 10, 10]] },
    { note: 'Routine growth check. Weight and height on the 50th percentile. Vaccines up to date.', dx: ['Z00.1', 'Routine child health examination'], rx: [['Vitamin B-complex', 'Standard', '0-1-0', 30, 30]] },
  ],
  Gynecologist: [
    { note: 'Antenatal visit at 24 weeks. Fetal movements good. No complaints.', dx: ['Z34.0', 'Supervision of normal pregnancy'], rx: [['Calcium with Vitamin D3', '500 mg', '0-1-0', 30, 30]], labs: { tests: ['CBC', 'URINE'], result: 'Haemoglobin 11.4 g/dL. Urine normal.' } },
    { note: 'Irregular cycles for three months. Pregnancy test negative.', dx: ['N92.6', 'Irregular menstruation'], rx: [['Vitamin B-complex', 'Standard', '0-1-0', 30, 30]], labs: { tests: ['TSH'], result: 'TSH 3.8 mIU/L.' } },
  ],
  Dermatologist: [
    { note: 'Itchy red patches on both forearms for three weeks.', dx: ['L25.9', 'Contact dermatitis'], rx: [['Hydrocortisone', '1%', '1-0-1', 7, 1], ['Cetirizine', '10 mg', '0-0-1', 7, 7]] },
    { note: 'Pimples on face for six months, worse before periods.', dx: ['L70.0', 'Acne vulgaris'], rx: [['Azithromycin', '500 mg', '1-0-0', 3, 3]] },
  ],
  'ENT Specialist': [
    { note: 'Blocked nose and sneezing every morning for a month.', dx: ['J30.4', 'Allergic rhinitis'], rx: [['Cetirizine', '10 mg', '0-0-1', 10, 10]] },
    { note: 'Right ear pain for two days after a cold. Ear drum red.', dx: ['H66.9', 'Otitis media'], rx: [['Amoxicillin', '500 mg', '1-1-1', 5, 15], ['Paracetamol', '500 mg', '1-1-1', 3, 9]] },
  ],
  Nephrologist: [
    { note: 'Chronic kidney disease stage 3 follow-up. Swelling of feet less.', dx: ['N18.3', 'Chronic kidney disease, stage 3'], rx: [['Amlodipine', '5 mg', '1-0-0', 30, 30], ['Calcium with Vitamin D3', '500 mg', '0-1-0', 30, 30]], labs: { tests: ['RFT'], result: 'Creatinine 1.9 mg/dL, urea 58 mg/dL.' } },
    { note: 'Burning micturition and frequency for three days.', dx: ['N39.0', 'Urinary tract infection'], rx: [['Ciprofloxacin', '500 mg', '1-0-1', 5, 10]], labs: { tests: ['URINE'], result: 'Pus cells 15-20/hpf.' } },
  ],
  Dentist: [
    { note: 'Pain in lower left molar for a week. Deep caries, restored today.', dx: ['K02.1', 'Caries of dentine'], rx: [['Ibuprofen', '400 mg', '1-0-1', 3, 6]] },
    { note: 'Bleeding gums while brushing. Scaling done.', dx: ['K05.1', 'Chronic gingivitis'], rx: [['Povidone iodine', '5%, 100 ml', 'gargle 1-0-1', 7, 1]] },
  ],
};

const METHODS_ONLINE: PaymentMethod[] = ['ESEWA', 'KHALTI', 'FONEPAY'];

export interface ActivityRefs {
  hospitals: HospitalDto[];
  departments: DepartmentDto[];
  profiles: DoctorProfileDto[];
  approvals: DoctorApprovalDto[];
  assignments: DoctorAssignmentDto[];
  memberships: MockMembership[];
  medicines: MedicineDto[];
  labTests: MockLabTest[];
  /** Appointments already in the seed; their slots are not booked again. */
  existing: AppointmentDto[];
}

export interface Activity {
  patients: PatientDto[];
  users: MockUser[];
  appointments: AppointmentDto[];
  invoices: InvoiceDto[];
  payments: PaymentDto[];
  refunds: RefundDto[];
  visits: VisitDto[];
  vitals: VitalsDto[];
  notes: ClinicalNoteDto[];
  diagnoses: DiagnosisDto[];
  prescriptions: PrescriptionDto[];
  labOrders: LabOrderDto[];
  medicineOrders: MedicineOrderDto[];
  consents: ConsentDto[];
  leaves: DoctorLeaveDto[];
  notifications: NotificationDto[];
  auditLogs: AuditLogDto[];
}

const PAST_DAYS = 14;
const FUTURE_DAYS = 7;
const PATIENTS = 60;

const plus = (iso: string, minutes: number) => new Date(new Date(iso).getTime() + minutes * 60000).toISOString();
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHhmm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

export function buildActivity(now: Date, refs: ActivityRefs): Activity {
  const r = rng(20261216);
  const out: Activity = {
    patients: [], users: [], appointments: [], invoices: [], payments: [], refunds: [], visits: [], vitals: [], notes: [],
    diagnoses: [], prescriptions: [], labOrders: [], medicineOrders: [], consents: [], leaves: [], notifications: [], auditLogs: [],
  };
  const today = nptToday(now);
  const nowIso = now.toISOString();
  const nowMin = nptMinutes(nowIso);
  /** Events that already happened today are never later than now. */
  const past = (iso: string) => (iso < nowIso ? iso : plus(nowIso, -1));

  // ---- patients ----
  const cities = refs.hospitals.map((h) => h.address);
  for (let i = 1; i <= PATIENTS; i++) {
    const gender: Gender = r.chance(0.5) ? 'FEMALE' : 'MALE';
    const name = `${r.pick(gender === 'FEMALE' ? FIRST_F : FIRST_M)} ${r.pick(LAST)}`;
    const id = `pt-d${pad(i, 3)}`;
    const phone = `98${r.pick(['41', '51', '61', '01', '11', '45', '56'])}${pad(200000 + i * 97, 6)}`;
    const age = r.chance(0.2) ? r.int(1, 14) : r.int(18, 78);
    const dob = addDaysNpt(today, -(age * 365 + r.int(0, 364)));
    const home = r.pick(cities);
    const p: PatientDto = { id, name, phone, dob, gender, address: { country: 'Nepal', state: home.state, district: home.district, city: home.city, street: r.pick(STREETS) } };
    out.patients.push(p);
    out.users.push({ id, name, phone, kind: 'PATIENT', globalPositions: ['PATIENT'], active: true });
  }
  // A few patients let a second hospital read their records.
  for (let i = 0; i < 8; i++) {
    const p = out.patients[i * 7];
    const h = refs.hospitals[(i * 3) % refs.hospitals.length];
    out.consents.push({ id: `consent-d${i + 1}`, patientId: p.id, grantedToHospitalId: h.id, active: true, createdAt: plus(nowIso, -r.int(2, 20) * 1440) });
  }

  // ---- bookable assignments, and a few leave days ----
  const approved = (a: DoctorAssignmentDto) => refs.approvals.some((x) => x.doctorProfileId === a.doctorProfileId && x.hospitalId === a.hospitalId && x.status === 'APPROVED');
  const hospitalOf = (id: string) => refs.hospitals.find((h) => h.id === id)!;
  const bookable = refs.assignments.filter((a) => a.active && approved(a) && hospitalOf(a.hospitalId).active);
  bookable.forEach((a, i) => {
    if (i % 6 !== 2) return;
    const date = addDaysNpt(today, 2 + (i % 4));
    if (sessionsOn(a, date).length === 0) return;
    out.leaves.push({ id: `lv-d${i}`, doctorProfileId: a.doctorProfileId, hospitalId: a.hospitalId, date, reason: r.pick(['Medical conference', 'Family function', 'Training workshop']) });
  });

  // ---- appointments ----
  const userOfProfile = (profileId: string) => refs.memberships.find((m) => m.doctorProfileId === profileId)?.userId ?? '';
  const receptionistOf = (hospitalId: string) => refs.memberships.find((m) => m.hospitalId === hospitalId && m.positions.includes('RECEPTIONIST'))?.userId ?? '';
  const pharmacistOf = (hospitalId: string) => refs.memberships.find((m) => m.hospitalId === hospitalId && m.positions.includes('PHARMACIST'))?.userId ?? '';
  const medicine = (hospitalId: string, name: string) => refs.medicines.find((m) => m.hospitalId === hospitalId && m.name === name);
  let seq = 0;
  const busy = new Set<string>(); // patient|date: one appointment per patient per day
  const taken = new Set(refs.existing.map((x) => `${x.assignmentId}|${x.start}`));
  const usedTokens = new Set(refs.existing.filter((x) => x.tokenNo !== undefined).map((x) => `${x.assignmentId}|${x.start}|${x.tokenNo}`));
  /** Next free token number of a session. */
  const nextToken = (assignmentId: string, start: string, from: number) => {
    let n = from;
    while (usedTokens.has(`${assignmentId}|${start}|${n}`)) n += 1;
    usedTokens.add(`${assignmentId}|${start}|${n}`);
    return n;
  };

  for (const a of bookable) {
    const hospital = hospitalOf(a.hospitalId);
    const dept = refs.departments.find((d) => d.id === a.departmentId)!;
    const profile = refs.profiles.find((p) => p.id === a.doctorProfileId)!;
    const cases = CASES[profile.specialty ?? ''] ?? CASES['General Physician'];
    const doctorUser = userOfProfile(profile.id);

    for (let offset = -PAST_DAYS; offset <= FUTURE_DAYS; offset++) {
      const date = addDaysNpt(today, offset);
      const sessions = sessionsOn(a, date, out.leaves);
      for (const s of sessions) {
        // Starts of this session: every slot, or one shared start for a token queue.
        const length = toMin(s.end) - toMin(s.start);
        const capacity = a.mode === 'SLOT' ? Math.floor(length / (s.slotMinutes ?? 15)) : Math.min(s.tokenLimit ?? 20, 14);
        const fill = offset < 0 ? r.between(0.35, 0.7, 2) : offset === 0 ? r.between(0.5, 0.75, 2) : Math.max(0.1, 0.55 - offset * 0.06);
        const count = Math.max(offset <= 0 ? 1 : 0, Math.round(capacity * fill));
        const picked = new Set<number>();
        while (picked.size < Math.min(count, capacity)) picked.add(r.int(0, capacity - 1));
        const order = [...picked].sort((x, y) => x - y);

        order.forEach((k, idx) => {
          const patient = out.patients[r.int(0, out.patients.length - 1)];
          const key = `${patient.id}|${date}`;
          const slotMin = a.mode === 'SLOT' ? toMin(s.start) + k * (s.slotMinutes ?? 15) : toMin(s.start);
          const start = instantFromNpt(date, toHhmm(slotMin));
          if (busy.has(key) || (a.mode === 'SLOT' && taken.has(`${a.id}|${start}`))) return;
          busy.add(key);
          seq += 1;
          const end = a.mode === 'SLOT' ? plus(start, s.slotMinutes ?? 15) : instantFromNpt(date, s.end);
          // When this patient is actually seen: slot time, or spread over the session for tokens.
          const seenMin = a.mode === 'SLOT' ? slotMin : toMin(s.start) + Math.round((idx * length) / Math.max(order.length, 1));

          let status: AppointmentStatus;
          if (offset < 0) status = r.chance(0.08) ? 'NO_SHOW' : r.chance(0.09) ? 'CANCELLED' : 'COMPLETED';
          else if (offset > 0) status = r.chance(0.07) ? 'CANCELLED' : 'BOOKED';
          else if (seenMin + 20 <= nowMin) status = r.chance(0.06) ? 'NO_SHOW' : 'COMPLETED';
          else if (seenMin <= nowMin) status = 'IN_CONSULTATION';
          else status = seenMin - nowMin <= 90 && r.chance(0.6) ? 'CHECKED_IN' : 'BOOKED';
          const source: AppointmentSource = offset > 0 ? (r.chance(0.8) ? 'ONLINE' : 'PHONE') : r.pick<AppointmentSource>(['ONLINE', 'ONLINE', 'WALK_IN', 'WALK_IN', 'PHONE']);

          const id = `appt-d${seq}`;
          const invoiceId = `inv-d${seq}`;
          const rawBookedAt = plus(start, -(source === 'WALK_IN' ? 30 : r.int(1, 6) * 1440 + r.int(0, 600)));
          const bookedAt = rawBookedAt < nowIso ? rawBookedAt : plus(nowIso, -r.int(5, 120)); // never in the future
          const appt: AppointmentDto = {
            id,
            ref: `${hospital.code}-${date.replace(/-/g, '')}-${pad(5000 + seq, 4)}`,
            hospitalId: hospital.id,
            departmentId: dept.id,
            doctorProfileId: profile.id,
            assignmentId: a.id,
            patientId: patient.id,
            start,
            end,
            status,
            source,
            invoiceId,
            patientName: patient.name,
            doctorName: profile.name,
            departmentName: dept.name,
            hospitalName: hospital.name,
          };
          if (a.mode === 'TOKEN') appt.tokenNo = nextToken(a.id, start, idx + 1);
          if (status === 'CHECKED_IN' || status === 'IN_CONSULTATION' || status === 'COMPLETED') appt.checkedInAt = past(instantFromNpt(date, toHhmm(Math.max(toMin(s.start) - 30, seenMin - r.int(5, 25)))));
          if (status === 'IN_CONSULTATION' || status === 'COMPLETED') appt.calledAt = instantFromNpt(date, toHhmm(seenMin));
          out.appointments.push(appt);

          // Invoice and payment: online bookings are paid up front, phone bookings at the desk, walk-ins in cash.
          const lines: InvoiceLineDto[] = [{ kind: 'CONSULTATION', refId: id, description: `Consultation, ${profile.name}`, qty: 1, unitPaisa: a.feePaisa, amountPaisa: a.feePaisa }];
          const paidUpFront = source === 'ONLINE' || (status === 'COMPLETED' || status === 'IN_CONSULTATION' || status === 'CHECKED_IN');
          const method: PaymentMethod = source === 'WALK_IN' ? (r.chance(0.7) ? 'CASH' : r.pick(METHODS_ONLINE)) : source === 'ONLINE' ? r.pick(METHODS_ONLINE) : r.chance(0.5) ? 'CASH' : r.pick(METHODS_ONLINE);
          const invoice: InvoiceDto = { id: invoiceId, hospitalId: hospital.id, patientId: patient.id, lines, totalPaisa: 0, paidPaisa: 0, status: 'UNPAID', createdAt: bookedAt, appointmentId: id };
          const pay = (amount: number, at: string) => {
            const payment: PaymentDto = { id: `pay-d${seq}-${out.payments.length}`, invoiceId, method, amountPaisa: amount, status: 'SUCCESS', at: past(at) };
            if (method !== 'CASH') payment.providerRef = `${method.slice(0, 3)}${pad((seq * 7919 + out.payments.length) % 99999999, 8)}`;
            out.payments.push(payment);
            invoice.paidPaisa += amount;
            return payment;
          };

          // The visit: vitals, note, diagnosis, prescription, sometimes labs and a medicine order.
          if (status === 'COMPLETED' || status === 'IN_CONSULTATION') {
            const c = r.pick(cases);
            const visitId = `vis-d${seq}`;
            const startedAt = appt.calledAt!;
            const visit: VisitDto = { id: visitId, appointmentId: id, patientId: patient.id, doctorProfileId: profile.id, hospitalId: hospital.id, startedAt };
            if (status === 'COMPLETED') visit.closedAt = past(plus(startedAt, r.int(8, 22)));
            out.visits.push(visit);
            const child = patient.dob && patient.dob > addDaysNpt(today, -15 * 365);
            out.vitals.push({
              visitId,
              bpSys: child ? r.int(90, 105) : r.int(108, 158),
              bpDia: child ? r.int(55, 68) : r.int(68, 98),
              pulse: r.int(64, child ? 110 : 96),
              tempC: r.between(36.4, 38.4, 1),
              weightKg: child ? r.int(10, 40) : r.int(45, 88),
              spo2: r.int(95, 99),
              recordedAt: past(plus(startedAt, 2)),
            });
            out.notes.push({ id: `note-d${seq}-1`, visitId, version: 1, text: c.note, authorId: doctorUser, createdAt: past(plus(startedAt, 6)) });
            out.diagnoses.push({ id: `dx-d${seq}`, visitId, code: c.dx[0], text: c.dx[1] });
            if (status === 'COMPLETED') {
              const rxLines = c.rx
                .map(([name, dose, frequency, days, qty]) => ({ med: medicine(hospital.id, name), dose, frequency, days, qty }))
                .filter((x) => !!x.med)
                .map((x) => ({ medicineId: x.med!.id, dose: x.dose, frequency: x.frequency, days: x.days, qty: x.qty }));
              const rxId = `rx-d${seq}`;
              if (rxLines.length > 0) out.prescriptions.push({ id: rxId, visitId, lines: rxLines });
              if (c.labs && r.chance(0.7)) {
                const labId = `lab-d${seq}`;
                const resulted = offset < 0 || r.chance(0.5);
                const lab: LabOrderDto = { id: labId, visitId, tests: c.labs.tests, status: resulted ? 'RESULTED' : 'ORDERED' };
                if (resulted) lab.resultText = c.labs.result;
                out.labOrders.push(lab);
                for (const code of c.labs.tests) {
                  const test = refs.labTests.find((t) => t.hospitalId === hospital.id && t.code === code);
                  if (test) lines.push({ kind: 'LAB', refId: labId, description: test.name, qty: 1, unitPaisa: test.pricePaisa, amountPaisa: test.pricePaisa });
                }
              }
              // Medicines: dispensed for older visits, still waiting at the pharmacy for the last day.
              if (rxLines.length > 0 && r.chance(0.6)) {
                const dispensed = offset < -1 || (offset < 0 && r.chance(0.5));
                const order: MedicineOrderDto = {
                  id: `mo-d${seq}`,
                  hospitalId: hospital.id,
                  prescriptionId: rxId,
                  patientId: patient.id,
                  lines: rxLines.map((l) => ({ medicineId: l.medicineId, qty: l.qty })),
                  status: dispensed ? 'DISPENSED' : 'PENDING',
                  createdAt: visit.closedAt!,
                  patientName: patient.name,
                };
                if (dispensed) {
                  order.invoiceId = invoiceId;
                  for (const l of rxLines) {
                    const m = refs.medicines.find((x) => x.id === l.medicineId)!;
                    lines.push({ kind: 'MEDICINE', refId: order.id, description: `${m.name} ${m.strength}`, qty: l.qty, unitPaisa: m.pricePaisa, amountPaisa: m.pricePaisa * l.qty });
                  }
                }
                if (offset < 0 || dispensed) out.medicineOrders.push(order);
              }
            }
          }

          invoice.totalPaisa = lines.reduce((sum, l) => sum + l.amountPaisa, 0);
          const consult = a.feePaisa;
          if (status === 'COMPLETED') {
            pay(consult, paidUpFront && source === 'ONLINE' ? bookedAt : appt.checkedInAt ?? start);
            if (invoice.totalPaisa > consult) pay(invoice.totalPaisa - consult, plus(appt.calledAt ?? start, 25));
          } else if (status === 'IN_CONSULTATION' || status === 'CHECKED_IN') {
            pay(consult, source === 'ONLINE' ? bookedAt : appt.checkedInAt!);
          } else if (status === 'NO_SHOW' || status === 'BOOKED') {
            if (source === 'ONLINE') pay(consult, bookedAt);
          } else if (status === 'CANCELLED') {
            if (source === 'ONLINE') {
              const p = pay(consult, bookedAt);
              const amount = Math.round((consult * hospital.settings.refundPercent) / 100);
              out.refunds.push({ id: `rf-d${seq}`, paymentId: p.id, amountPaisa: amount, reason: 'Cancelled in time', at: past(plus(bookedAt, r.int(60, 1440))) });
              invoice.status = amount >= consult ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
            } else invoice.status = 'VOID';
          }
          if (invoice.status === 'UNPAID' && invoice.paidPaisa >= invoice.totalPaisa && invoice.totalPaisa > 0) invoice.status = 'PAID';
          out.invoices.push(invoice);

          // Booking confirmations (SMS) for recent and upcoming bookings; a few still queued.
          if (offset >= -2 && source !== 'WALK_IN') {
            const when = `${date} ${toHhmm(slotMin)}`;
            out.notifications.push({
              id: `ntf-d${seq}`,
              channel: r.chance(0.8) ? 'SMS' : 'WHATSAPP',
              to: patient.phone,
              template: status === 'CANCELLED' ? 'BOOKING_CANCELLED' : 'BOOKING_CONFIRMED',
              status: offset > 1 && r.chance(0.3) ? 'QUEUED' : r.chance(0.04) ? 'FAILED' : 'SENT',
              createdAt: bookedAt,
              body: status === 'CANCELLED'
                ? `${BRAND}: booking ${appt.ref} with ${profile.name} at ${hospital.name} on ${when} is cancelled. Refund: ${formatNpr(Math.round((consult * hospital.settings.refundPercent) / 100))}.`
                : `${BRAND}: booking ${appt.ref} confirmed with ${profile.name} at ${hospital.name} on ${when}.`,
              hospitalId: hospital.id,
              appointmentId: id,
            });
          }

          // A light audit trail: desk bookings and doctors reading patient history.
          if (source !== 'ONLINE' && offset <= 0) {
            out.auditLogs.push({ id: `aud-d${seq}-b`, at: bookedAt, userId: receptionistOf(hospital.id), hospitalId: hospital.id, action: 'CREATE', entity: 'Appointment', entityId: id, patientId: patient.id });
          }
          if (status === 'COMPLETED' && r.chance(0.3)) {
            out.auditLogs.push({ id: `aud-d${seq}-h`, at: past(plus(appt.calledAt!, 1)), userId: doctorUser, hospitalId: hospital.id, action: 'READ', entity: 'PatientHistory', entityId: patient.id, patientId: patient.id });
          }
        });
      }
    }
  }

  // Pharmacy staff dispensing shows up in the audit log too.
  for (const o of out.medicineOrders.filter((x) => x.status === 'DISPENSED')) {
    out.auditLogs.push({ id: `aud-${o.id}`, at: past(plus(o.createdAt, 15)), userId: pharmacistOf(o.hospitalId), hospitalId: o.hospitalId, action: 'DISPENSE', entity: 'MedicineOrder', entityId: o.id, patientId: o.patientId });
  }
  out.auditLogs.sort((x, y) => x.at.localeCompare(y.at));
  out.notifications.sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  return out;
}
