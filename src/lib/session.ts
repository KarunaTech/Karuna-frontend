/* Staff sign-in session (per browser tab, like the original). */
import * as Store from './store';
import type { Staff } from './types';

const SKEY = 'medibook_session';
const HKEY = 'medibook_hospital';

export function currentUser(): Staff | null {
  if (typeof window === 'undefined') return null;
  const id = sessionStorage.getItem(SKEY);
  return (id && Store.staffById(id)) || null;
}

/** The hospital this staff member manages. Admins can switch between hospitals. */
export function currentHospitalId(u: Staff): string {
  if (u.role !== 'admin') return u.hospitalId || '';
  let h = sessionStorage.getItem(HKEY);
  if (!h || !Store.hospital(h)) {
    h = Store.hospitals({ includeInactive: true })[0]?.id || '';
    sessionStorage.setItem(HKEY, h);
  }
  return h;
}

export function signIn(u: Staff) {
  sessionStorage.setItem(SKEY, u.id);
  Store.notify();
}

export function signOut() {
  sessionStorage.removeItem(SKEY);
  sessionStorage.removeItem(HKEY);
  Store.notify();
}

export function setHospital(id: string) {
  sessionStorage.setItem(HKEY, id);
  Store.notify();
}

export function clearSession() {
  sessionStorage.clear();
  Store.notify();
}
