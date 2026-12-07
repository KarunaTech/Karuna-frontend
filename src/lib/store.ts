/*
 * MediBook data layer.
 * There is no server or database: everything is kept in the browser's localStorage.
 * Every write re-reads the latest saved data first, so two open tabs (e.g. a patient
 * tab and a front-desk tab) cannot double-book the same slot.
 *
 * This module only works in the browser. Pages render it after mount (see ClientOnly in _app).
 */
import type {
  Appointment, Data, Department, Doctor, Hospital, Leave, Pick, Role, Session, Slot, Source, Staff, Status, WorkStatus,
} from './types';

const KEY = 'medibook_data_v1';
const VERSION = 1;
export const MAX_ADVANCE_DAYS = 30; // how far ahead anyone can book
export const SEARCH_DAYS = 14; // window used for "next available" searches
const ACTIVE: Status[] = ['booked', 'checked-in', 'in-consultation', 'completed']; // statuses that occupy a slot

/* ---------------- utilities ---------------- */
const pad = (n: number) => String(n).padStart(2, '0');
const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseISO = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s: string, n: number) => {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
};
export const today = () => toISO(new Date());
export const t2m = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
export const m2t = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const nowMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};
export const normPhone = (p: unknown) => String(p || '').replace(/\D/g, '');
export const isActive = (a: Appointment) => ACTIVE.includes(a.status);

/** All slot start times ("HH:MM") for a doctor's working day. */
export function doctorTimes(doc: Doctor) {
  const out = new Set<string>();
  (doc.sessions || []).forEach((s) => {
    for (let m = t2m(s.start); m + doc.slotMinutes <= t2m(s.end); m += doc.slotMinutes) out.add(m2t(m));
  });
  return [...out].sort();
}

function makeRef(s: Data, code: string) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let ref: string;
  do {
    ref = code + '-';
    for (let i = 0; i < 6; i++) ref += chars[Math.floor(Math.random() * chars.length)];
  } while (s.appointments.some((a) => a.ref === ref));
  return ref;
}

/* ---------------- demo seed data ---------------- */
const SEED: { code: string; name: string; city: string; address: string; phone: string; depts: Record<string, string[]> }[] = [
  {
    code: 'RCH', name: 'Riverside City Hospital', city: 'Riverside',
    address: '12 River Road, Riverside', phone: '+1 555 010 1000',
    depts: {
      'General Medicine': ['Dr. Anita Sharma', 'Dr. Rohan Mehta'],
      Pediatrics: ['Dr. Grace Lee'],
      Orthopedics: ['Dr. Samuel Ortiz'],
      Cardiology: ['Dr. Priya Nair'],
    },
  },
  {
    code: 'GVM', name: 'Green Valley Medical Center', city: 'Green Valley',
    address: '45 Hillside Avenue, Green Valley', phone: '+1 555 020 2000',
    depts: {
      'General Medicine': ['Dr. Michael Chen'],
      Gynecology: ['Dr. Sarah Thompson', 'Dr. Leena Joshi'],
      Dermatology: ['Dr. Omar Haddad'],
      ENT: ['Dr. Elena Rossi'],
    },
  },
  {
    code: 'SCH', name: 'Sunrise Community Hospital', city: 'Lakeside',
    address: '8 Sunrise Boulevard, Lakeside', phone: '+1 555 030 3000',
    depts: {
      'General Medicine': ['Dr. David Kim', 'Dr. Fatima Ali'],
      Pediatrics: ['Dr. James Walker'],
      Neurology: ['Dr. Nora Fischer'],
      Ophthalmology: ['Dr. Arjun Rao'],
    },
  },
];
const QUALS: Record<string, string> = {
  'General Medicine': 'MBBS, MD (Internal Medicine)',
  Pediatrics: 'MBBS, MD (Pediatrics)',
  Orthopedics: 'MBBS, MS (Orthopedics)',
  Cardiology: 'MBBS, DM (Cardiology)',
  Gynecology: 'MBBS, MS (Obstetrics & Gynecology)',
  Dermatology: 'MBBS, MD (Dermatology)',
  ENT: 'MBBS, MS (ENT)',
  Neurology: 'MBBS, DM (Neurology)',
  Ophthalmology: 'MBBS, MS (Ophthalmology)',
};
const TEMPLATES: { days: number[]; sessions: Session[]; slotMinutes: number }[] = [
  { days: [1, 2, 3, 4, 5, 6], sessions: [{ start: '09:00', end: '13:00' }], slotMinutes: 15 },
  { days: [0, 1, 2, 3, 4, 5], sessions: [{ start: '10:00', end: '13:00' }, { start: '16:00', end: '19:00' }], slotMinutes: 20 },
  { days: [1, 2, 3, 4, 5], sessions: [{ start: '08:30', end: '12:30' }, { start: '14:00', end: '17:00' }], slotMinutes: 15 },
  { days: [0, 2, 4, 6], sessions: [{ start: '14:00', end: '20:00' }], slotMinutes: 30 },
];
const SAMPLE_PATIENTS: [string, string, number, string][] = [
  ['Liam Carter', '555-201-1001', 34, 'Male'],
  ['Olivia Brown', '555-201-1002', 28, 'Female'],
  ['Noah Wilson', '555-201-1003', 61, 'Male'],
  ['Emma Davis', '555-201-1004', 45, 'Female'],
  ['Aarav Patel', '555-201-1005', 9, 'Male'],
  ['Sophia Martinez', '555-201-1006', 52, 'Female'],
  ['Ethan Clark', '555-201-1007', 39, 'Male'],
  ['Mia Robinson', '555-201-1008', 23, 'Female'],
  ['Lucas Young', '555-201-1009', 70, 'Male'],
  ['Ava Hernandez', '555-201-1010', 31, 'Female'],
  ['Kabir Singh', '555-201-1011', 47, 'Male'],
  ['Zara Ahmed', '555-201-1012', 26, 'Female'],
];

function seed(): Data {
  const s: Data = { version: VERSION, hospitals: [], departments: [], doctors: [], staff: [], leaves: [], appointments: [] };
  let ti = 0;
  SEED.forEach((h) => {
    const hosp: Hospital = { id: uid('hosp'), code: h.code, name: h.name, city: h.city, address: h.address, phone: h.phone, active: true };
    s.hospitals.push(hosp);
    Object.entries(h.depts).forEach(([dname, docs]) => {
      const dept: Department = { id: uid('dept'), hospitalId: hosp.id, name: dname };
      s.departments.push(dept);
      docs.forEach((name) => {
        const t = TEMPLATES[ti++ % TEMPLATES.length];
        s.doctors.push({
          id: uid('doc'), hospitalId: hosp.id, departmentId: dept.id, name,
          qualification: QUALS[dname] || 'MBBS',
          days: [...t.days], sessions: t.sessions.map((x) => ({ ...x })), slotMinutes: t.slotMinutes, active: true,
        });
      });
    });
    s.staff.push({
      id: uid('staff'), hospitalId: hosp.id, name: `${h.name} Front Desk`,
      username: `${h.code.toLowerCase()}.staff`, password: 'staff123', role: 'staff',
    });
  });
  s.staff.unshift({ id: uid('staff'), hospitalId: null, name: 'System Administrator', username: 'admin', password: 'admin123', role: 'admin' });
  addSamples(s);
  return s;
}

function addSamples(s: Data) {
  const t = today();
  const now = nowMin();
  const sources: Source[] = ['online', 'walk-in', 'phone'];
  let n = 0;
  s.doctors.forEach((doc, di) => {
    [t, addDays(t, 1)].forEach((date, dayIdx) => {
      if (!doc.days.includes(parseISO(date).getDay())) return;
      const times = doctorTimes(doc);
      [0, 2, 3, 5, 8].forEach((idx, k) => {
        if (idx >= times.length || (di + k + dayIdx) % 3 === 0) return;
        const [name, phone, age, gender] = SAMPLE_PATIENTS[n++ % SAMPLE_PATIENTS.length];
        const time = times[idx];
        let status: Status = 'booked';
        if (date === t) {
          if (t2m(time) + doc.slotMinutes <= now) status = k % 4 === 3 ? 'no-show' : 'completed';
          else if (t2m(time) - now < 90) status = 'checked-in';
        }
        const hosp = s.hospitals.find((h) => h.id === doc.hospitalId)!;
        s.appointments.push({
          id: uid('appt'), ref: makeRef(s, hosp.code), hospitalId: doc.hospitalId, departmentId: doc.departmentId,
          doctorId: doc.id, date, time, token: idx + 1,
          patient: { name, phone, age, gender, email: '' },
          reason: 'Routine consultation', source: sources[k % 3], status,
          createdAt: Date.now(), createdBy: 'Sample data',
          history: [{ at: Date.now(), by: 'Sample data', action: 'Sample appointment created' }],
        });
      });
    });
  });
}

/* ---------------- persistence + change notification ---------------- */
let cache: Data | null = null;
let version = 0;
const listeners = new Set<() => void>();

function read(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      if (d && d.version === VERSION) return d;
    }
  } catch (e) {
    console.warn('MediBook: saved data could not be read, starting fresh.', e);
  }
  const fresh = seed();
  localStorage.setItem(KEY, JSON.stringify(fresh));
  return fresh;
}

/** The current data, loaded from localStorage on first use. */
function st(): Data {
  if (!cache) cache = read();
  return cache;
}

function emit() {
  version++;
  listeners.forEach((fn) => fn());
}

function write() {
  localStorage.setItem(KEY, JSON.stringify(cache));
  emit();
}

/** Re-read the latest data (another tab may have changed it), apply fn, save. */
function mutate<T>(fn: (s: Data) => T): T {
  cache = read();
  const result = fn(cache);
  write();
  return result;
}

if (typeof window !== 'undefined') {
  // Another tab changed the data (e.g. a patient booked while the staff dashboard is open).
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    cache = read();
    emit();
  });
  // Slots "pass" as the clock moves; refresh live views every minute.
  setInterval(emit, 60 * 1000);
}

/** For useSyncExternalStore: re-render whenever data changes (this tab, another tab, or the clock). */
export const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
export const getVersion = () => version;
/** Tell subscribers to redraw, e.g. after session changes that live outside the data. */
export const notify = emit;

/* ---------------- queries ---------------- */
export const hospital = (id: string | null | undefined) => st().hospitals.find((h) => h.id === id) || null;
export const department = (id: string | null | undefined) => st().departments.find((d) => d.id === id) || null;
export const doctor = (id: string | null | undefined) => st().doctors.find((d) => d.id === id) || null;
export const appointment = (id: string | null | undefined) => st().appointments.find((a) => a.id === id) || null;

export function hospitals({ includeInactive = false } = {}) {
  return st().hospitals.filter((h) => includeInactive || h.active !== false);
}
export function departments(hospitalId: string) {
  return st().departments.filter((d) => d.hospitalId === hospitalId).sort((a, b) => a.name.localeCompare(b.name));
}
export function doctors(hospitalId: string, { departmentId = '', includeInactive = false } = {}) {
  return st().doctors
    .filter((d) => d.hospitalId === hospitalId && (!departmentId || d.departmentId === departmentId) && (includeInactive || d.active !== false))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export function appointments(filter: (a: Appointment) => boolean = () => true) {
  return st().appointments.filter(filter);
}
export function leaves(doctorId: string): Leave[] {
  return st().leaves.filter((l) => l.doctorId === doctorId).sort((a, b) => a.date.localeCompare(b.date));
}

/** Can this doctor be booked on this date? */
export function workStatus(doctorId: string, date: string): WorkStatus {
  const doc = doctor(doctorId);
  if (!doc || doc.active === false) return { ok: false, reason: 'Unavailable' };
  const h = hospital(doc.hospitalId);
  if (!h || h.active === false) return { ok: false, reason: 'Unavailable' };
  if (date < today()) return { ok: false, reason: 'Past date' };
  if (date > addDays(today(), MAX_ADVANCE_DAYS)) return { ok: false, reason: 'Too far ahead' };
  if (!doc.days.includes(parseISO(date).getDay())) return { ok: false, reason: 'Off day' };
  if (st().leaves.some((l) => l.doctorId === doctorId && l.date === date)) return { ok: false, reason: 'On leave' };
  return { ok: true, reason: '' };
}

/** Slots for a doctor on a date. */
export function slots(doctorId: string, date: string, { ignoreApptId = null as string | null } = {}): Slot[] {
  const doc = doctor(doctorId);
  if (!doc || !workStatus(doctorId, date).ok) return [];
  const taken = new Map<string, Appointment>();
  st().appointments.forEach((a) => {
    if (a.doctorId === doctorId && a.date === date && isActive(a) && a.id !== ignoreApptId) taken.set(a.time, a);
  });
  const isToday = date === today();
  const now = nowMin();
  return doctorTimes(doc).map((time, i) => {
    const appt = taken.get(time) || null;
    const past = isToday && t2m(time) < now;
    return { time, token: i + 1, appt, past, available: !appt && !past };
  });
}

export function nextAvailable(doctorId: string, from = today()): Pick | null {
  for (let i = 0; i < SEARCH_DAYS; i++) {
    const date = addDays(from, i);
    const s = slots(doctorId, date).find((x) => x.available);
    if (s) return { doctorId, date, time: s.time, token: s.token };
  }
  return null;
}

/** Earliest free slot across doctors of a hospital (optionally one department). */
export function earliestAvailable(hospitalId: string, departmentId = ''): Pick | null {
  const docs = doctors(hospitalId, { departmentId });
  for (let i = 0; i < SEARCH_DAYS; i++) {
    const date = addDays(today(), i);
    let best: Pick | null = null;
    docs.forEach((d) => {
      const s = slots(d.id, date).find((x) => x.available);
      if (s && (!best || s.time < best.time)) best = { doctorId: d.id, date, time: s.time, token: s.token };
    });
    if (best) return best;
  }
  return null;
}

export function findByPhone(phone: string, ref = '') {
  const p = normPhone(phone);
  const r = ref.trim().toUpperCase();
  return st().appointments
    .filter((a) => normPhone(a.patient.phone) === p && (!r || a.ref === r))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
}

export function lastPatientByPhone(phone: string) {
  const p = normPhone(phone);
  if (p.length < 7) return null;
  const list = st().appointments.filter((a) => normPhone(a.patient.phone) === p).sort((a, b) => b.createdAt - a.createdAt);
  return list[0] ? list[0].patient : null;
}

/* ---------------- appointment writes ---------------- */
function validateSlot(doc: Doctor, date: string, time: string, ignoreApptId: string | null = null) {
  const ws = workStatus(doc.id, date);
  if (!ws.ok) throw new Error(`${doc.name} is not available on that date (${ws.reason.toLowerCase()}).`);
  const slot = slots(doc.id, date, { ignoreApptId }).find((x) => x.time === time);
  if (!slot) throw new Error("That time is not one of the doctor's slots.");
  if (slot.appt) throw new Error('Sorry, that slot was just taken. Please choose another time.');
  if (slot.past) throw new Error('That time has already passed. Please choose a later slot.');
  return slot;
}

export interface NewAppointment {
  doctorId: string;
  date: string;
  time: string;
  source?: Source;
  status?: Status;
  reason?: string;
  patient: { name?: string; phone?: string; age?: string | number; gender?: string; email?: string };
}

export function createAppointment(input: NewAppointment, actor = 'Patient (online)') {
  return mutate((s) => {
    const doc = doctor(input.doctorId);
    if (!doc) throw new Error('Doctor not found.');
    const hosp = hospital(doc.hospitalId)!;
    const p = input.patient || {};
    const name = String(p.name || '').trim();
    const phone = String(p.phone || '').trim();
    if (!name) throw new Error('Patient name is required.');
    if (normPhone(phone).length < 7) throw new Error('Please enter a valid phone number (at least 7 digits).');
    const slot = validateSlot(doc, input.date, input.time);
    const dup = s.appointments.find(
      (a) => a.doctorId === doc.id && a.date === input.date && ['booked', 'checked-in', 'in-consultation'].includes(a.status) &&
        normPhone(a.patient.phone) === normPhone(phone),
    );
    if (dup) throw new Error(`This patient already has an appointment with ${doc.name} that day (ref ${dup.ref}).`);

    const status: Status = input.status === 'checked-in' && input.date === today() ? 'checked-in' : 'booked';
    const now = Date.now();
    const source = input.source || 'online';
    const appt: Appointment = {
      id: uid('appt'), ref: makeRef(s, hosp.code), hospitalId: hosp.id, departmentId: doc.departmentId, doctorId: doc.id,
      date: input.date, time: input.time, token: slot.token,
      patient: {
        name, phone,
        age: p.age ? Number(p.age) : '',
        gender: p.gender || '',
        email: String(p.email || '').trim(),
      },
      reason: String(input.reason || '').trim(),
      source,
      status, createdAt: now, createdBy: actor,
      history: [{ at: now, by: actor, action: `Booked (${source})` }],
    };
    if (status === 'checked-in') appt.history.push({ at: now, by: actor, action: 'Checked in' });
    s.appointments.push(appt);
    return appt;
  });
}

const STATUS_LABEL: Record<Status, string> = {
  booked: 'Booked', 'checked-in': 'Checked in', 'in-consultation': 'Sent to doctor',
  completed: 'Completed', cancelled: 'Cancelled', 'no-show': 'Marked no-show',
};

export function setStatus(id: string, status: Status, actor: string, note = '') {
  return mutate((s) => {
    const a = s.appointments.find((x) => x.id === id);
    if (!a) throw new Error('Appointment not found.');
    if (['cancelled', 'completed', 'no-show'].includes(a.status)) throw new Error(`This appointment is already ${a.status}.`);
    a.status = status;
    a.history.push({ at: Date.now(), by: actor, action: STATUS_LABEL[status] + (note ? ` — ${note}` : '') });
    return a;
  });
}

export function cancelByPatient(id: string, phone: string) {
  const a = appointment(id);
  if (!a || normPhone(a.patient.phone) !== normPhone(phone)) throw new Error('Appointment not found.');
  if (a.status !== 'booked') throw new Error('Only upcoming appointments can be cancelled online. Please contact the hospital.');
  return setStatus(id, 'cancelled', 'Patient (online)');
}

export function reschedule(id: string, { doctorId, date, time }: { doctorId: string; date: string; time: string }, actor: string) {
  return mutate((s) => {
    const a = s.appointments.find((x) => x.id === id);
    if (!a) throw new Error('Appointment not found.');
    if (!['booked', 'checked-in'].includes(a.status)) throw new Error('Only booked or checked-in appointments can be rescheduled.');
    const doc = doctor(doctorId);
    if (!doc || doc.hospitalId !== a.hospitalId) throw new Error('Choose a doctor from the same hospital.');
    const slot = validateSlot(doc, date, time, a.id);
    const before = `${doctor(a.doctorId)?.name || 'Doctor'} ${a.date} ${a.time}`;
    Object.assign(a, { doctorId: doc.id, departmentId: doc.departmentId, date, time, token: slot.token });
    if (a.status === 'checked-in' && date !== today()) a.status = 'booked';
    a.history.push({ at: Date.now(), by: actor, action: `Rescheduled from ${before} to ${doc.name} ${date} ${time}` });
    return a;
  });
}

/** Front-desk "call next": finish whoever is with the doctor, send the next checked-in patient in. */
export function callNext(doctorId: string, actor: string) {
  return mutate((s) => {
    const t = today();
    const mine = s.appointments.filter((a) => a.doctorId === doctorId && a.date === t);
    mine.filter((a) => a.status === 'in-consultation').forEach((a) => {
      a.status = 'completed';
      a.history.push({ at: Date.now(), by: actor, action: 'Completed' });
    });
    const next = mine.filter((a) => a.status === 'checked-in').sort((x, y) => x.time.localeCompare(y.time))[0];
    if (next) {
      next.status = 'in-consultation';
      next.history.push({ at: Date.now(), by: actor, action: 'Sent to doctor' });
    }
    return next || null;
  });
}

/* ---------------- hospital / doctor management ---------------- */
export function addDepartment(hospitalId: string, name: string) {
  return mutate((s) => {
    const n = String(name || '').trim();
    if (!n) throw new Error('Department name is required.');
    if (s.departments.some((d) => d.hospitalId === hospitalId && d.name.toLowerCase() === n.toLowerCase())) throw new Error('That department already exists.');
    const d = { id: uid('dept'), hospitalId, name: n };
    s.departments.push(d);
    return d;
  });
}

export function removeDepartment(id: string) {
  return mutate((s) => {
    if (s.doctors.some((d) => d.departmentId === id)) throw new Error('Move or remove the doctors in this department first.');
    s.departments = s.departments.filter((d) => d.id !== id);
  });
}

export interface DoctorInput {
  id?: string | null;
  hospitalId: string;
  departmentId: string;
  name: string;
  qualification: string;
  days: number[];
  sessions: Session[];
  slotMinutes: number | string;
  active: boolean;
}

export function saveDoctor(data: DoctorInput) {
  return mutate((s) => {
    const name = String(data.name || '').trim();
    if (!name) throw new Error('Doctor name is required.');
    if (!s.departments.some((d) => d.id === data.departmentId && d.hospitalId === data.hospitalId)) throw new Error('Choose a department.');
    if (!data.days || !data.days.length) throw new Error('Select at least one working day.');
    if (!data.sessions || !data.sessions.length) throw new Error('Add at least one working session.');
    const slotMinutes = Number(data.slotMinutes);
    if (!(slotMinutes >= 5 && slotMinutes <= 120)) throw new Error('Slot length must be between 5 and 120 minutes.');
    data.sessions.forEach((x) => {
      if (t2m(x.end) - t2m(x.start) < slotMinutes) throw new Error(`Session ${x.start}–${x.end} is shorter than one slot.`);
    });
    const fields = {
      hospitalId: data.hospitalId, departmentId: data.departmentId, name,
      qualification: String(data.qualification || '').trim(),
      days: data.days.map(Number).sort(), sessions: data.sessions, slotMinutes, active: data.active !== false,
    };
    if (data.id) {
      const d = s.doctors.find((x) => x.id === data.id);
      if (!d) throw new Error('Doctor not found.');
      Object.assign(d, fields);
      return d;
    }
    const d: Doctor = { id: uid('doc'), ...fields };
    s.doctors.push(d);
    return d;
  });
}

export function addLeave(doctorId: string, date: string, reason: string) {
  return mutate((s) => {
    if (!date) throw new Error('Pick a date.');
    if (date < today()) throw new Error('Leave cannot be added for a past date.');
    if (s.leaves.some((l) => l.doctorId === doctorId && l.date === date)) throw new Error('Leave already exists for that date.');
    const l = { id: uid('leave'), doctorId, date, reason: String(reason || '').trim() };
    s.leaves.push(l);
    return s.appointments.filter((a) => a.doctorId === doctorId && a.date === date && ['booked', 'checked-in'].includes(a.status)).length;
  });
}

export function removeLeave(id: string) {
  return mutate((s) => {
    s.leaves = s.leaves.filter((l) => l.id !== id);
  });
}

export interface HospitalInput {
  id?: string | null;
  name: string;
  code: string;
  city: string;
  address: string;
  phone: string;
  active: boolean;
}

export function saveHospital(data: HospitalInput) {
  return mutate((s) => {
    const name = String(data.name || '').trim();
    const code = String(data.code || '').trim().toUpperCase();
    if (!name) throw new Error('Hospital name is required.');
    if (!/^[A-Z]{2,5}$/.test(code)) throw new Error('Code must be 2–5 letters (used in booking references).');
    if (s.hospitals.some((h) => h.code === code && h.id !== data.id)) throw new Error('Another hospital already uses that code.');
    const fields = {
      name, code, city: String(data.city || '').trim(), address: String(data.address || '').trim(),
      phone: String(data.phone || '').trim(), active: data.active !== false,
    };
    if (data.id) {
      const h = s.hospitals.find((x) => x.id === data.id)!;
      Object.assign(h, fields);
      return h;
    }
    const h: Hospital = { id: uid('hosp'), ...fields };
    s.hospitals.push(h);
    s.departments.push({ id: uid('dept'), hospitalId: h.id, name: 'General Medicine' });
    return h;
  });
}

/* ---------------- staff accounts ---------------- */
export const staffById = (id: string | null | undefined) => st().staff.find((u) => u.id === id) || null;
export const staffList = () => st().staff.slice();

export function login(username: string, password: string) {
  cache = read();
  const u = cache.staff.find((x) => x.username.toLowerCase() === String(username).trim().toLowerCase() && x.password === password);
  if (!u) throw new Error('Incorrect username or password.');
  if (u.role !== 'admin' && !hospital(u.hospitalId)) throw new Error('This account is not linked to a hospital.');
  return u;
}

export interface StaffInput {
  id?: string;
  name: string;
  username: string;
  password: string;
  role: Role;
  hospitalId: string;
}

export function saveStaff(data: StaffInput) {
  return mutate((s) => {
    const username = String(data.username || '').trim().toLowerCase();
    if (!String(data.name || '').trim()) throw new Error('Name is required.');
    if (!/^[a-z0-9._-]{3,}$/.test(username)) throw new Error('Username: at least 3 characters (letters, numbers, . _ -).');
    if (s.staff.some((u) => u.username === username && u.id !== data.id)) throw new Error('Username already taken.');
    if (!data.id && String(data.password || '').length < 6) throw new Error('Password must be at least 6 characters.');
    if (data.role !== 'admin' && !s.hospitals.some((h) => h.id === data.hospitalId)) throw new Error('Choose a hospital for this staff member.');
    const u: Staff = {
      id: data.id || uid('staff'), name: data.name.trim(), username, role: data.role === 'admin' ? 'admin' : 'staff',
      hospitalId: data.role === 'admin' ? null : data.hospitalId, password: data.password,
    };
    s.staff.push(u);
    return u;
  });
}

export function removeStaff(id: string, currentUserId: string) {
  return mutate((s) => {
    if (id === currentUserId) throw new Error('You cannot remove your own account.');
    const u = s.staff.find((x) => x.id === id);
    if (u && u.role === 'admin' && s.staff.filter((x) => x.role === 'admin').length === 1) throw new Error('At least one administrator is required.');
    s.staff = s.staff.filter((x) => x.id !== id);
  });
}

/* ---------------- backup ---------------- */
export function exportData() {
  return JSON.stringify(read(), null, 2);
}
export function importData(text: string) {
  const d = JSON.parse(text);
  const keys = ['hospitals', 'departments', 'doctors', 'staff', 'leaves', 'appointments'] as const;
  if (!d || d.version !== VERSION || !keys.every((k) => Array.isArray(d[k]))) throw new Error('This is not a valid MediBook backup file.');
  cache = d;
  write();
}
export function reset() {
  cache = seed();
  write();
}
