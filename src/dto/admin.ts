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
