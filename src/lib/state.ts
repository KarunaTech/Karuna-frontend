/*
 * UI state that survives moving between pages, exactly like the original app:
 * the booking wizard, the doctor/hospital searches and the "my appointments" lookup.
 * Each piece is a small module-level store with a React hook.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { Concern, DoctorQuery, HospitalQuery } from './search';
import { today } from './store';
import type { Appointment } from './types';

function createState<T extends object>(initial: () => T) {
  let value = initial();
  const listeners = new Set<() => void>();
  const get = () => value;
  const set = (patch: Partial<T>) => {
    value = { ...value, ...patch };
    listeners.forEach((fn) => fn());
  };
  const reset = (patch: Partial<T> = {}) => {
    value = { ...initial(), ...patch };
    listeners.forEach((fn) => fn());
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  function useValue(): [T, (patch: Partial<T>) => void] {
    const v = useSyncExternalStore(subscribe, get, get);
    return [v, useCallback(set, [])];
  }
  return { get, set, reset, use: useValue };
}

/* Booking wizard */
export interface BookingState {
  step: number;
  hospitalId: string | null;
  deptId: string;
  doctorId: string | null;
  date: string | null;
  time: string | null;
  last: Appointment | null;
  concern: Concern | null;
}
export const booking = createState<BookingState>(() => ({
  step: 1, hospitalId: null, deptId: '', doctorId: null, date: null, time: null, last: null, concern: null,
}));

/* Doctor search (home card + Find doctors page) */
export const finder = createState<DoctorQuery & { sort: 'soon' | 'name' }>(() => ({ q: '', city: '', dept: '', when: '', sort: 'soon' }));

/* Hospital search */
export const hospitalFinder = createState<HospitalQuery>(() => ({ q: '', city: '', dept: '', sort: 'name' }));

/* Staff appointments list filters */
export const staffView = createState<{ date: string; doctorId: string; status: string; q: string }>(() => ({
  date: today(), doctorId: '', status: '', q: '',
}));

/* My appointments lookup */
export const lookup = createState<{ phone: string; ref: string }>(() => ({ phone: '', ref: '' }));
