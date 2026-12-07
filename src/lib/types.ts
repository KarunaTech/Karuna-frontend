export type Status = 'booked' | 'checked-in' | 'in-consultation' | 'completed' | 'cancelled' | 'no-show';
export type Source = 'online' | 'walk-in' | 'phone';
export type Role = 'admin' | 'staff';

export interface Hospital {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  active: boolean;
}

export interface Department {
  id: string;
  hospitalId: string;
  name: string;
}

export interface Session {
  start: string; // "HH:MM"
  end: string;
}

export interface Doctor {
  id: string;
  hospitalId: string;
  departmentId: string;
  name: string;
  qualification: string;
  days: number[]; // 0 = Sunday
  sessions: Session[];
  slotMinutes: number;
  active: boolean;
}

export interface Staff {
  id: string;
  hospitalId: string | null;
  name: string;
  username: string;
  password: string;
  role: Role;
}

export interface Leave {
  id: string;
  doctorId: string;
  date: string;
  reason: string;
}

export interface Patient {
  name: string;
  phone: string;
  age: number | '';
  gender: string;
  email: string;
}

export interface HistoryEntry {
  at: number;
  by: string;
  action: string;
}

export interface Appointment {
  id: string;
  ref: string;
  hospitalId: string;
  departmentId: string;
  doctorId: string;
  date: string; // "YYYY-MM-DD"
  time: string; // "HH:MM"
  token: number;
  patient: Patient;
  reason: string;
  source: Source;
  status: Status;
  createdAt: number;
  createdBy: string;
  history: HistoryEntry[];
}

export interface Data {
  version: number;
  hospitals: Hospital[];
  departments: Department[];
  doctors: Doctor[];
  staff: Staff[];
  leaves: Leave[];
  appointments: Appointment[];
}

export interface Slot {
  time: string;
  token: number;
  appt: Appointment | null;
  past: boolean;
  available: boolean;
}

/** A specific free slot: who, when and which token. */
export interface Pick {
  doctorId: string;
  date: string;
  time: string;
  token: number;
}

export interface WorkStatus {
  ok: boolean;
  reason: string;
}
