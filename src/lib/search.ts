/* Patient-side search: doctors, hospitals and "book by symptom" concerns. */
import * as Store from './store';
import type { Doctor, Hospital, Pick } from './types';

export interface Concern {
  key: string;
  dept: string;
  title: string;
}

/* Common health concerns, each mapped to the department that treats it. */
export const CONCERNS: Concern[] = [
  { key: 'period', dept: 'Gynecology', title: 'Period doubts or pregnancy' },
  { key: 'skin', dept: 'Dermatology', title: 'Acne, pimples or skin issues' },
  { key: 'fever', dept: 'General Medicine', title: 'Cold, cough or fever' },
  { key: 'child', dept: 'Pediatrics', title: 'Child not feeling well' },
  { key: 'heart', dept: 'Cardiology', title: 'Chest pain or heart concerns' },
  { key: 'bone', dept: 'Orthopedics', title: 'Joint, bone or back pain' },
  { key: 'ent', dept: 'ENT', title: 'Ear, nose or throat problems' },
  { key: 'neuro', dept: 'Neurology', title: 'Headache, migraine or dizziness' },
  { key: 'eye', dept: 'Ophthalmology', title: 'Eye pain or blurry vision' },
];

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const deptByName = (hospitalId: string, name: string) =>
  Store.departments(hospitalId).find((d) => sameName(d.name, name)) || null;

/** Hospitals that have a department with this name and at least one active doctor in it. */
export const hospitalsFor = (deptName: string) =>
  Store.hospitals().filter((h) => {
    const d = deptByName(h.id, deptName);
    return d && Store.doctors(h.id, { departmentId: d.id }).length;
  });

/** Cities and department names across all active hospitals, for the filter dropdowns. */
export function filterOptions() {
  const hs = Store.hospitals();
  const cities = [...new Set(hs.map((h) => h.city).filter(Boolean))].sort();
  const depts = [...new Set(hs.flatMap((h) => Store.departments(h.id).map((d) => d.name)))].sort();
  return { hs, cities, depts };
}

/**
 * Up to `max` doctors with their next free slot (real data), soonest first.
 * Different departments are picked first so patients see a varied choice.
 */
export function nextOpenSlots(docs: Doctor[], max = 7): Pick[] {
  const all = docs.map((d) => Store.nextAvailable(d.id)).filter((x): x is Pick => !!x)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const picked: Pick[] = [];
  const seen = new Set<string>();
  all.forEach((n) => {
    const dep = Store.doctor(n.doctorId)!.departmentId;
    if (picked.length < max && !seen.has(dep)) {
      picked.push(n);
      seen.add(dep);
    }
  });
  all.forEach((n) => {
    if (picked.length < max && !picked.includes(n)) picked.push(n);
  });
  return picked.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

// Everyday words patients use, so "skin", "child" or "heart" find the right speciality.
const SYNONYMS: Record<string, string> = {
  'General Medicine': 'fever cold cough flu general physician gp checkup infection diabetes sugar blood pressure bp',
  Pediatrics: 'child children kid kids baby babies infant paediatrics paediatrician pediatrician vaccination',
  Orthopedics: 'bone bones joint joints knee back spine fracture sprain orthopaedic orthopedic',
  Cardiology: 'heart chest cardiac cardiologist palpitations blood pressure bp',
  Gynecology: 'women woman pregnancy pregnant period periods obstetrics gynaecology gynaecologist gynecologist',
  Dermatology: 'skin acne pimple pimples rash hair allergy dermatologist eczema',
  ENT: 'ear ears nose throat sinus hearing tonsils',
  Neurology: 'brain headache migraine nerve nerves seizure dizziness stroke neurologist',
  Ophthalmology: 'eye eyes vision sight glasses cataract ophthalmologist',
};

export const WHEN: [string, string][] = [['', 'Any time'], ['0', 'Today'], ['1', 'By tomorrow'], ['2', 'Next 3 days'], ['6', 'This week']];

const words = (t: string) => String(t).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const STOP = new Set(['dr', 'doctor', 'doctors', 'the', 'a', 'an', 'for', 'in', 'at', 'near', 'and', 'with', 'my', 'of', 'specialist', 'hospital']);

export interface DoctorHit {
  d: Doctor;
  h: Hospital;
  dept: string;
  next: Pick | null;
  words: string[];
  hits?: number;
}

export function doctorIndex(): DoctorHit[] {
  return Store.hospitals().flatMap((h) => Store.doctors(h.id).map((d) => {
    const dept = Store.department(d.departmentId)?.name || '';
    return {
      d, h, dept, next: Store.nextAvailable(d.id),
      words: words([d.name, d.qualification, dept, SYNONYMS[dept] || '', h.name, h.city, h.address].join(' ')),
    };
  }));
}

export interface DoctorQuery {
  q: string;
  city: string;
  dept: string;
  when: string;
}

/** Returns { list, partial }. If no doctor matches every word, the closest matches are returned with partial = true. */
export function searchDoctors(f: DoctorQuery, sort: 'soon' | 'name') {
  const tokens = words(f.q).filter((w) => !STOP.has(w));
  const cutoff = f.when === '' ? null : Store.addDays(Store.today(), +f.when);
  const pool = doctorIndex().filter((x) =>
    (!f.city || x.h.city === f.city) &&
    (!f.dept || sameName(x.dept, f.dept)) &&
    (!cutoff || (x.next && x.next.date <= cutoff)));
  pool.forEach((x) => (x.hits = tokens.filter((tok) => x.words.some((w) => w.startsWith(tok))).length));
  const best = Math.max(0, ...pool.map((x) => x.hits!));
  const list = tokens.length ? pool.filter((x) => x.hits === best && best > 0) : pool;
  const key = (x: DoctorHit) => (x.next ? x.next.date + x.next.time : '9999');
  list.sort((a, b) => (sort === 'name' ? 0 : key(a).localeCompare(key(b))) || a.d.name.localeCompare(b.d.name));
  return { list, partial: tokens.length > 1 && best > 0 && best < tokens.length };
}

/** The five most-staffed specialities, used as quick-pick chips. */
export function popularDepts(hs: Hospital[], depts: string[]) {
  return depts
    .map((n) => [n, hs.reduce((c, h) => {
      const d = deptByName(h.id, n);
      return c + (d ? Store.doctors(h.id, { departmentId: d.id }).length : 0);
    }, 0)] as const)
    .sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n]) => n);
}

export interface HospitalHit {
  h: Hospital;
  depts: string[];
  docs: Doctor[];
  next: Pick | null;
  openToday: boolean;
  words: string[];
}

function hospitalIndex(): HospitalHit[] {
  const t = Store.today();
  return Store.hospitals().map((h) => {
    const depts = Store.departments(h.id).map((d) => d.name);
    const docs = Store.doctors(h.id);
    return {
      h, depts, docs,
      next: Store.earliestAvailable(h.id),
      openToday: docs.some((d) => Store.workStatus(d.id, t).ok),
      words: words([h.name, h.city, h.address, ...depts, ...depts.map((d) => SYNONYMS[d] || '')].join(' ')),
    };
  });
}

export interface HospitalQuery {
  q: string;
  city: string;
  dept: string;
  sort: 'name' | 'soon' | 'doctors';
}

export function searchHospitals(f: HospitalQuery) {
  const tokens = words(f.q).filter((w) => !STOP.has(w));
  const list = hospitalIndex().filter((x) =>
    (!f.city || x.h.city === f.city) &&
    (!f.dept || x.depts.some((d) => sameName(d, f.dept))) &&
    tokens.every((tok) => x.words.some((w) => w.startsWith(tok))));
  const key = (x: HospitalHit) => (x.next ? x.next.date + x.next.time : '9999');
  return list.sort((a, b) =>
    f.sort === 'doctors' ? b.docs.length - a.docs.length || a.h.name.localeCompare(b.h.name)
      : f.sort === 'soon' ? key(a).localeCompare(key(b)) || a.h.name.localeCompare(b.h.name)
        : a.h.name.localeCompare(b.h.name));
}
