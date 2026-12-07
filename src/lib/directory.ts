/* Patient-side directory: hospitals, departments, doctors and the "book by symptom" concerns, read through the public API. */
import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from '@/api';
import type { DepartmentDto, DoctorAssignmentDto, DoctorProfileDto, DoctorSearchQuery, HospitalDto, IsoInstant } from '@/dto';
import type { MessageKey } from '@/i18n';

export interface Concern {
  key: string;
  /** Department name the concern is treated in. */
  dept: string;
  title: MessageKey;
}

/** Common health concerns, each mapped to the department that treats it. */
export const CONCERNS: Concern[] = [
  { key: 'period', dept: 'Gynecology', title: 'concern.period' },
  { key: 'skin', dept: 'Dermatology', title: 'concern.skin' },
  { key: 'fever', dept: 'General Medicine', title: 'concern.fever' },
  { key: 'child', dept: 'Pediatrics', title: 'concern.child' },
  { key: 'heart', dept: 'Cardiology', title: 'concern.heart' },
  { key: 'bone', dept: 'Orthopedics', title: 'concern.bone' },
  { key: 'ent', dept: 'ENT', title: 'concern.ent' },
  { key: 'neuro', dept: 'Neurology', title: 'concern.neuro' },
  { key: 'eye', dept: 'Ophthalmology', title: 'concern.eye' },
];

// Everyday words patients type, mapped to the speciality that treats them ("heart" finds Cardiology).
const SYNONYMS: Record<string, string> = {
  'General Medicine': 'fever cold cough flu physician gp checkup infection diabetes sugar',
  Pediatrics: 'child children kid kids baby babies infant paediatrics paediatrician pediatrician vaccination',
  Orthopedics: 'bone bones joint joints knee back spine fracture sprain orthopaedic',
  Cardiology: 'heart chest cardiac palpitations bp',
  Gynecology: 'women woman pregnancy pregnant period periods obstetrics gynaecology',
  Dermatology: 'skin acne pimple pimples rash hair allergy eczema',
  ENT: 'ear ears nose throat sinus hearing tonsils',
  Neurology: 'brain headache migraine nerve nerves seizure dizziness stroke',
  Ophthalmology: 'eye eyes vision sight glasses cataract',
};

const WORD_TO_DEPT = new Map<string, string>();
for (const [dept, words] of Object.entries(SYNONYMS)) {
  for (const w of words.split(' ')) if (!WORD_TO_DEPT.has(w)) WORD_TO_DEPT.set(w, dept);
}

/** Swap everyday words for the speciality name the API searches on. */
export function expandQuery(q: string): string {
  return q.trim().split(/\s+/).filter(Boolean).map((w) => WORD_TO_DEPT.get(w.toLowerCase()) ?? w).join(' ');
}

/** Does a department's name cover this concern's department ("Gynecology and Obstetrics" covers "Gynecology")? */
export const deptMatches = (deptName: string, wanted: string) => deptName.toLowerCase().includes(wanted.trim().toLowerCase());

export interface Catalog {
  ready: boolean;
  hospitals: HospitalDto[];
  departments: DepartmentDto[];
  hospital(id: string): HospitalDto | undefined;
  department(id: string): DepartmentDto | undefined;
  departmentsOf(hospitalId: string): DepartmentDto[];
}

/** Active hospitals and their departments. */
export function useCatalog(): Catalog {
  const hq = useQuery({ queryKey: ['public', 'hospitals'], queryFn: () => api.booking.listHospitals(), staleTime: 60_000 });
  const hospitals = useMemo(() => hq.data ?? [], [hq.data]);
  const dq = useQueries({
    queries: hospitals.map((h) => ({
      queryKey: ['public', 'departments', h.id],
      queryFn: () => api.booking.listDepartments({ hospitalId: h.id }),
      staleTime: 60_000,
    })),
  });
  const loaded = dq.map((q) => q.data);
  const key = loaded.map((d) => (d ? d.length : '-')).join(',');
  return useMemo<Catalog>(() => {
    const departments = loaded.flatMap((d) => d ?? []);
    return {
      ready: hq.isSuccess && dq.every((q) => q.isSuccess),
      hospitals,
      departments,
      hospital: (id) => hospitals.find((h) => h.id === id),
      department: (id) => departments.find((d) => d.id === id),
      departmentsOf: (hospitalId) => departments.filter((d) => d.hospitalId === hospitalId),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospitals, key, hq.isSuccess]);
}

/** One doctor at one hospital and department. */
export interface DoctorHit {
  profile: DoctorProfileDto;
  assignment: DoctorAssignmentDto;
  hospital?: HospitalDto;
  deptName: string;
  /** Earliest free start over all of the doctor's assignments. */
  nextAvailable?: IsoInstant;
  /** The doctor works in only one place, so `nextAvailable` is for this assignment. */
  single: boolean;
}

/** Bookable doctors (the API only returns approved profiles with an active assignment at an active hospital). */
export function useDoctorHits(query: DoctorSearchQuery, catalog: Catalog) {
  const q = useQuery({
    queryKey: ['public', 'doctors', query],
    queryFn: () => api.booking.searchDoctors(query),
    staleTime: 15_000,
  });
  const hits = useMemo<DoctorHit[]>(
    () => (q.data ?? []).flatMap((r) => r.assignments.map((assignment) => ({
      profile: r.profile,
      assignment,
      hospital: catalog.hospital(assignment.hospitalId),
      deptName: catalog.department(assignment.departmentId)?.name ?? '',
      nextAvailable: r.nextAvailable,
      single: r.assignments.length === 1,
    }))),
    [q.data, catalog],
  );
  return { hits, query: q };
}

/** Doctors with a known next free start, soonest first; different departments come first so patients see variety. */
export function nextOpenPicks(hits: DoctorHit[], max = 7): (DoctorHit & { nextAvailable: IsoInstant })[] {
  const all = hits
    .filter((h): h is DoctorHit & { nextAvailable: IsoInstant } => h.single && !!h.nextAvailable)
    .sort((a, b) => a.nextAvailable.localeCompare(b.nextAvailable));
  const picked: typeof all = [];
  const seen = new Set<string>();
  for (const h of all) {
    if (picked.length < max && !seen.has(h.assignment.departmentId)) {
      picked.push(h);
      seen.add(h.assignment.departmentId);
    }
  }
  for (const h of all) if (picked.length < max && !picked.includes(h)) picked.push(h);
  return picked.sort((a, b) => a.nextAvailable.localeCompare(b.nextAvailable));
}

/** Doctor counts per hospital id. */
export function countByHospital(hits: DoctorHit[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const h of hits) out.set(h.assignment.hospitalId, (out.get(h.assignment.hospitalId) ?? 0) + 1);
  return out;
}
