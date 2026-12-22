/* Session: token storage, restore on load, position routing. Staff token lives in sessionStorage (per tab), patient token in localStorage. */
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, api, getAuthToken, setAuthToken } from '@/api';
import { prepareSharedStore, usesSharedStore } from '@/api/sharedStore';
import type { PatientOtpVerifyRequest, Position, SessionDto, StaffLoginRequest, StaffMembershipDto } from '@/dto';
import { POSITIONS } from '@/dto/common';
import { getDeviceId } from './device';
import { setUnauthenticatedHandler } from './query';

const STAFF_TOKEN_KEY = 'karun_staff_token';
const PATIENT_TOKEN_KEY = 'karun_patient_token';
const HOSPITAL_KEY = 'karun_hospital';
const POSITION_KEY = 'karun_active_position';

export const POSITION_HOME: Record<Position, string> = {
  PLATFORM_ADMIN: '/platform',
  CLIENT_ADMIN: '/hospital',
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
  /** Positions the user can work in right now, in display order. */
  positions: Position[];
  hospitalId: string | null;
  /** The position the user chose in the position picker (one of `positions`; the first when none was chosen). */
  activePosition: Position | null;
  setActivePosition(position: Position): void;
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
  write('sessionStorage', POSITION_KEY, null);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<SessionDto | null>(null);
  const [ready, setReady] = useState(false);
  const [chosenHospital, setChosenHospital] = useState<string | null>(null);
  const [chosenPosition, setChosenPosition] = useState<Position | null>(null);

  // Restore the session from the stored token.
  useEffect(() => {
    let alive = true;
    const token = read('sessionStorage', STAFF_TOKEN_KEY) ?? read('localStorage', PATIENT_TOKEN_KEY);
    setChosenHospital(read('sessionStorage', HOSPITAL_KEY));
    const storedPosition = read('sessionStorage', POSITION_KEY);
    setChosenPosition(POSITIONS.find((r) => r === storedPosition) ?? null);
    // Staff site in demo mode: share the public site's demo data and device id first.
    const shared = usesSharedStore() ? prepareSharedStore().catch(() => undefined) : Promise.resolve();
    if (!token) {
      shared.then(() => alive && setReady(true));
      return () => {
        alive = false;
      };
    }
    setAuthToken(token);
    shared.then(() => api.auth.me()).then(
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
      setChosenPosition(null);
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
    write('sessionStorage', POSITION_KEY, null);
    setChosenHospital(null);
    setChosenPosition(null);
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
    setChosenPosition(null);
    setSession(null);
  }, [queryClient]);

  const switchHospital = useCallback((id: string) => {
    setChosenHospital(id);
    write('sessionStorage', HOSPITAL_KEY, id);
    queryClient.clear();
  }, [queryClient]);

  const setActivePosition = useCallback((position: Position) => {
    setChosenPosition(position);
    write('sessionStorage', POSITION_KEY, position);
  }, []);

  const value = useMemo<SessionApi>(() => {
    const memberships = session?.memberships ?? [];
    const hospitalId =
      (chosenHospital && memberships.some((m) => m.hospitalId === chosenHospital) ? chosenHospital : null) ??
      session?.activeHospitalId ??
      memberships[0]?.hospitalId ??
      null;
    const membership = memberships.find((m) => m.hospitalId === hospitalId) ?? null;
    const held = new Set<Position>([...(session?.user.globalPositions ?? []), ...(membership?.positions ?? [])]);
    const positions = POSITIONS.filter((r) => held.has(r));
    return {
      session,
      membership,
      positions,
      activePosition: chosenPosition && positions.includes(chosenPosition) ? chosenPosition : positions[0] ?? null,
      setActivePosition,
      hospitalId,
      ready,
      login,
      loginPatient,
      logout,
      refresh,
      switchHospital,
    };
  }, [session, chosenHospital, chosenPosition, setActivePosition, ready, login, loginPatient, logout, refresh, switchHospital]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionApi {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}

/** Where a signed-out visitor of a page for these positions should sign in. */
export function loginPathFor(positions: Position[]): string {
  return positions.length > 0 && positions.every((r) => r === 'PATIENT') ? '/patient/login' : '/login';
}
