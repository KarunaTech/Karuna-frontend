/* Session: token storage, restore on load, role routing. Staff token lives in sessionStorage (per tab), patient token in localStorage. */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, api, getAuthToken, setAuthToken } from '@/api';
import type { PatientOtpVerifyRequest, Role, SessionDto, StaffLoginRequest, StaffMembershipDto } from '@/dto';
import { ROLES } from '@/dto/common';
import { getDeviceId } from './device';
import { setUnauthenticatedHandler } from './query';

const STAFF_TOKEN_KEY = 'karun_staff_token';
const PATIENT_TOKEN_KEY = 'karun_patient_token';
const HOSPITAL_KEY = 'karun_hospital';
const ROLE_KEY = 'karun_active_role';

export const ROLE_HOME: Record<Role, string> = {
  PLATFORM_ADMIN: '/platform',
  HOSPITAL_ADMIN: '/hospital',
  DEPT_HEAD: '/department',
  RECEPTIONIST: '/reception',
  DOCTOR: '/doctor',
  PHARMACIST: '/pharmacy',
  PATIENT: '/patient',
};

export interface SessionApi {
  /** Null when signed out or while the session is being restored (see `ready`). */
  session: SessionDto | null;
  /** Membership of the active hospital (staff only). */
  membership: StaffMembershipDto | null;
  /** Roles the user can work in right now, in display order. */
  roles: Role[];
  hospitalId: string | null;
  /** The role the user chose in the role picker (one of `roles`; the first when none was chosen). */
  activeRole: Role | null;
  setActiveRole(role: Role): void;
  /** False until the stored token has been checked once. */
  ready: boolean;
  login(req: Omit<StaffLoginRequest, 'deviceId'> & { deviceId?: string }): Promise<void>;
  loginPatient(phone: string, otp: string): Promise<void>;
  logout(): void;
  /** Re-reads the session from the server (after the profile changed). */
  refresh(): Promise<void>;
  switchHospital(id: string): void;
}

const SessionContext = createContext<SessionApi | null>(null);

function read(storage: 'sessionStorage' | 'localStorage', key: string): string | null {
  try {
    return window[storage].getItem(key);
  } catch {
    return null;
  }
}

function write(storage: 'sessionStorage' | 'localStorage', key: string, value: string | null): void {
  try {
    if (value === null) window[storage].removeItem(key);
    else window[storage].setItem(key, value);
  } catch {
    // storage blocked: the session lasts until reload
  }
}

export function clearStoredSession(): void {
  setAuthToken(null);
  write('sessionStorage', STAFF_TOKEN_KEY, null);
  write('localStorage', PATIENT_TOKEN_KEY, null);
  write('sessionStorage', HOSPITAL_KEY, null);
  write('sessionStorage', ROLE_KEY, null);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<SessionDto | null>(null);
  const [ready, setReady] = useState(false);
  const [chosenHospital, setChosenHospital] = useState<string | null>(null);
  const [chosenRole, setChosenRole] = useState<Role | null>(null);

  // Restore the session from the stored token.
  useEffect(() => {
    let alive = true;
    const token = read('sessionStorage', STAFF_TOKEN_KEY) ?? read('localStorage', PATIENT_TOKEN_KEY);
    setChosenHospital(read('sessionStorage', HOSPITAL_KEY));
    const storedRole = read('sessionStorage', ROLE_KEY);
    setChosenRole(ROLES.find((r) => r === storedRole) ?? null);
    if (!token) {
      setReady(true);
      return;
    }
    setAuthToken(token);
    api.auth.me().then(
      (s) => {
        if (!alive) return;
        setSession(s);
        setReady(true);
      },
      (e) => {
        if (!alive) return;
        // Only a token the server rejects is forgotten; a network or 5xx failure keeps it for the next try.
        if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') clearStoredSession();
        setReady(true);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  // Any call that finds the session dead (expired, signed out elsewhere) ends it here too.
  useEffect(() => {
    setUnauthenticatedHandler(() => {
      if (!getAuthToken()) return;
      clearStoredSession();
      setChosenHospital(null);
      setChosenRole(null);
      setSession(null);
      queryClient.clear();
    });
    return () => setUnauthenticatedHandler(null);
  }, [queryClient]);

  const adopt = useCallback((s: SessionDto, staff: boolean) => {
    setAuthToken(s.token);
    write('sessionStorage', STAFF_TOKEN_KEY, staff ? s.token : null);
    write('localStorage', PATIENT_TOKEN_KEY, staff ? null : s.token);
    write('sessionStorage', HOSPITAL_KEY, null);
    write('sessionStorage', ROLE_KEY, null);
    setChosenHospital(null);
    setChosenRole(null);
    queryClient.clear();
    setSession(s);
  }, [queryClient]);

  const login = useCallback(async (req: Omit<StaffLoginRequest, 'deviceId'> & { deviceId?: string }) => {
    const s = await api.auth.staffLogin({ ...req, deviceId: req.deviceId ?? getDeviceId() });
    adopt(s, true);
  }, [adopt]);

  const loginPatient = useCallback(async (phone: string, otp: string) => {
    const body: PatientOtpVerifyRequest = { phone, otp };
    adopt(await api.auth.patientVerifyOtp(body), false);
  }, [adopt]);

  const refresh = useCallback(async () => {
    setSession(await api.auth.me());
  }, []);

  const logout = useCallback(() => {
    // Best effort: the token is dropped locally either way.
    api.auth.logout().catch(() => undefined).finally(() => queryClient.clear());
    clearStoredSession();
    setChosenHospital(null);
    setChosenRole(null);
    setSession(null);
  }, [queryClient]);

  const switchHospital = useCallback((id: string) => {
    setChosenHospital(id);
    write('sessionStorage', HOSPITAL_KEY, id);
    queryClient.clear();
  }, [queryClient]);

  const setActiveRole = useCallback((role: Role) => {
    setChosenRole(role);
    write('sessionStorage', ROLE_KEY, role);
  }, []);

  const value = useMemo<SessionApi>(() => {
    const memberships = session?.memberships ?? [];
    const hospitalId =
      (chosenHospital && memberships.some((m) => m.hospitalId === chosenHospital) ? chosenHospital : null) ??
      session?.activeHospitalId ??
      memberships[0]?.hospitalId ??
      null;
    const membership = memberships.find((m) => m.hospitalId === hospitalId) ?? null;
    const held = new Set<Role>([...(session?.user.globalRoles ?? []), ...(membership?.roles ?? [])]);
    const roles = ROLES.filter((r) => held.has(r));
    return {
      session,
      membership,
      roles,
      activeRole: chosenRole && roles.includes(chosenRole) ? chosenRole : roles[0] ?? null,
      setActiveRole,
      hospitalId,
      ready,
      login,
      loginPatient,
      logout,
      refresh,
      switchHospital,
    };
  }, [session, chosenHospital, chosenRole, setActiveRole, ready, login, loginPatient, logout, refresh, switchHospital]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionApi {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}

/** Where a signed-out visitor of a page for these roles should sign in. */
export function loginPathFor(roles: Role[]): string {
  return roles.length > 0 && roles.every((r) => r === 'PATIENT') ? '/patient/login' : '/login';
}
