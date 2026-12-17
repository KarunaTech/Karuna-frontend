import type { PaymentMethod } from './billing';
import type { NotificationChannel, NotificationStatus } from './booking';
import type { IsoDate, IsoInstant, MoneyPaisa } from './common';

/** One audited read or write. */
export interface AuditLogDto {
  /** Entry id. */
  id: string;
  /** When (UTC instant). */
  at: IsoInstant;
  /** Acting user (empty for refused anonymous logins). */
  userId: string;
  /** Acting user's name, resolved when the log is read. */
  userName?: string;
  /** Hospital context. */
  hospitalId?: string;
  /** Action, e.g. `READ`, `CREATE`, `UPDATE`, `LOGIN_REFUSED`. */
  action: string;
  /** Entity type, e.g. `Visit`. */
  entity: string;
  /** Entity id. */
  entityId: string;
  /** Patient whose data was touched. */
  patientId?: string;
  /** That patient's name, resolved when the log is read. */
  patientName?: string;
  /** Device used. */
  deviceId?: string;
}

/** Filters for the audit log of one hospital (the hospital is in the path). */
export interface AuditQuery {
  /** Only this user. */
  userId?: string;
  /** Only this patient. */
  patientId?: string;
  /** Only this action. */
  action?: string;
  /** From (UTC instant, inclusive). */
  from?: IsoInstant;
  /** To (UTC instant, exclusive). */
  to?: IsoInstant;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}

/** Filters for the platform-wide audit log (platform admin). */
export interface PlatformAuditQuery {
  /** Only this hospital; omit for all, including entries without a hospital such as refused logins. */
  hospitalId?: string;
  /** Only this user. */
  userId?: string;
  /** Only this patient. */
  patientId?: string;
  /** Only this action. */
  action?: string;
  /** From (UTC instant, inclusive). */
  from?: IsoInstant;
  /** To (UTC instant, exclusive). */
  to?: IsoInstant;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}

/** Filters for the notification outbox. */
export interface NotificationQuery {
  /** Only this channel. */
  channel?: NotificationChannel;
  /** Only this state. */
  status?: NotificationStatus;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}

/** Report period; the hospital is in the path (`/hospitals/{hospitalId}/reports`). */
export interface ReportQuery {
  /** First Nepal local date (inclusive). */
  from: IsoDate;
  /** Last Nepal local date (inclusive). */
  to: IsoDate;
}

/** A labelled count in a report. */
export interface ReportCountDto {
  /** Id of the department or doctor. */
  key: string;
  /** Display name. */
  label: string;
  /** Number of appointments. */
  count: number;
}

/** Appointment counts by status. */
export interface StatusCountsDto {
  /** All appointments (every status). */
  total: number;
  booked: number;
  checkedIn: number;
  inConsultation: number;
  completed: number;
  cancelled: number;
  noShow: number;
}

/** One day of a department overview. */
export interface DepartmentDayDto {
  /** Nepal local date. */
  date: IsoDate;
  /** Counts that day. */
  counts: StatusCountsDto;
}

/** One doctor in a department overview. */
export interface DepartmentDoctorStatsDto {
  /** Doctor profile id. */
  doctorProfileId: string;
  /** Doctor name. */
  name: string;
  /** Counts over the period. */
  counts: StatusCountsDto;
  /** Counts today. */
  today: StatusCountsDto;
  /** Consultation fees collected over the period (net of refunds), in paisa. */
  revenuePaisa: MoneyPaisa;
}

/** What a department head monitors: today's queue, the period's appointments per day and per doctor, and revenue. */
export interface DepartmentOverviewDto {
  /** Department id. */
  departmentId: string;
  /** First Nepal local date of the period (inclusive). */
  from: IsoDate;
  /** Last Nepal local date of the period (inclusive). */
  to: IsoDate;
  /** Today's counts. */
  today: StatusCountsDto;
  /** Counts over the period. */
  period: StatusCountsDto;
  /** Every day of the period, oldest first. */
  byDay: DepartmentDayDto[];
  /** Every doctor of the department, most appointments first. */
  byDoctor: DepartmentDoctorStatsDto[];
  /** Payments for the period's appointments minus their refunds, in paisa. */
  revenuePaisa: MoneyPaisa;
  /** No-shows ÷ appointments that should have happened in the period, 0–1. */
  noShowRate: number;
}

/** Hospital report for a period. */
export interface ReportDto {
  /** Appointments per department. */
  appointmentsByDepartment: ReportCountDto[];
  /** Appointments per doctor. */
  appointmentsByDoctor: ReportCountDto[];
  /** Net revenue (payments minus refunds) per payment method, in paisa. */
  revenueByMethodPaisa: Record<PaymentMethod, MoneyPaisa>;
  /** No-shows ÷ appointments that should have happened, 0–1. */
  noShowRate: number;
}
