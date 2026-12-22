import type { InvoiceDto, PaymentDto, PaymentIntentRequest, RefundDto } from './billing';
import type { IsoDate, IsoInstant, MoneyPaisa } from './common';
import type { DoctorAssignmentDto, DoctorProfileDto } from './doctor';

/** State of a slot or token as seen by a patient. */
export type SlotState = 'FREE' | 'HELD' | 'BOOKED' | 'PAST';

/** Appointment lifecycle. */
export type AppointmentStatus = 'BOOKED' | 'CHECKED_IN' | 'IN_CONSULTATION' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';

/** Where a booking came from. */
export type AppointmentSource = 'ONLINE' | 'WALK_IN' | 'PHONE';

/** Upcoming or past appointments. */
export type AppointmentPeriod = 'UPCOMING' | 'PAST';

/** Notification channel. */
export type NotificationChannel = 'SMS' | 'WHATSAPP' | 'EMAIL';

/** Delivery state of a notification. */
export type NotificationStatus = 'QUEUED' | 'SENT' | 'FAILED';

/** Patient doctor search; only `APPROVED` profiles with an active assignment are returned. */
export interface DoctorSearchQuery {
  /** Free text over doctor name, speciality, department and hospital. */
  q?: string;
  /** Only this hospital. */
  hospitalId?: string;
  /** Only this department. */
  departmentId?: string;
  /** Only hospitals in this city. */
  city?: string;
  /** Only doctors working on this Nepal local date. */
  date?: IsoDate;
}

/** An assignment as a patient sees it: with its own earliest free time. */
export interface BookableAssignmentDto extends DoctorAssignmentDto {
  /** Earliest free slot or token start of this assignment over the next 14 days (UTC instant). */
  nextAvailable?: IsoInstant;
}

/** One doctor in search results, sorted by next free time. */
export interface DoctorSearchResultDto {
  /** Approved profile. */
  profile: DoctorProfileDto;
  /** Active assignments (optionally filtered by the query), each with its own next free time. */
  assignments: BookableAssignmentDto[];
  /** Earliest free slot or token start over all listed assignments (UTC instant). */
  nextAvailable?: IsoInstant;
}

/** Day to show availability for. */
export interface AvailabilityQuery {
  /** Nepal local date, within the next 14 days. */
  date: IsoDate;
}

/** Slots or tokens of one assignment on one Nepal local date. */
export interface AvailabilityDto {
  /** Assignment id. */
  assignmentId: string;
  /** Nepal local date. */
  date: IsoDate;
  /** Slots (`SLOT` mode) or tokens (`TOKEN` mode) in time order. */
  slots: SlotDto[];
}

/** A bookable slot, or a token within a session. */
export interface SlotDto {
  /** Start (UTC instant). For tokens: the session start. */
  start: IsoInstant;
  /** End (UTC instant). For tokens: the session end. */
  end: IsoInstant;
  /** Token number within the session (`TOKEN` mode). */
  tokenNo?: number;
  /** Current state. */
  state: SlotState;
}

/** Holds a slot for 5 minutes while the patient pays. */
export interface CreateHoldRequest {
  /** Assignment id. */
  assignmentId: string;
  /** Slot start (UTC instant) exactly as returned by availability. */
  start: IsoInstant;
  /** Patient the hold is for (staff may book for any patient; patients only for themselves). */
  patientId: string;
}

/** A 5-minute hold on a slot. */
export interface SlotHoldDto {
  /** Hold id. */
  id: string;
  /** When the hold lapses (UTC instant); confirming later fails with `HOLD_EXPIRED`. */
  expiresAt: IsoInstant;
  /** Assignment id. */
  assignmentId: string;
  /** Slot start (UTC instant). */
  start: IsoInstant;
  /** Slot end (UTC instant). */
  end: IsoInstant;
  /** Token number (`TOKEN` mode). */
  tokenNo?: number;
}

/** Turns a hold into an appointment and pays the consultation fee. */
export interface ConfirmBookingRequest {
  /** Hold id. */
  holdId: string;
  /** Payment method. `CASH` is for staff only and leaves the invoice `UNPAID`. */
  payment: PaymentIntentRequest;
  /** Booking source; defaults to `ONLINE` for patients. Staff use `WALK_IN` or `PHONE`. */
  source?: AppointmentSource;
}

/** A confirmed booking with its invoice and payment. */
export interface BookingResultDto {
  /** The new appointment. */
  appointment: AppointmentDto;
  /** Invoice with the consultation line. */
  invoice: InvoiceDto;
  /** Payment, absent for `CASH` until recorded at the desk. */
  payment?: PaymentDto;
}

/** An appointment with a doctor. */
export interface AppointmentDto {
  /** Appointment id. */
  id: string;
  /** Human reference printed on the slip, e.g. `BIR-20261207-0042`. */
  ref: string;
  /** Hospital id. */
  hospitalId: string;
  /** Department id. */
  departmentId: string;
  /** Doctor profile id. */
  doctorProfileId: string;
  /** Assignment id. */
  assignmentId: string;
  /** Patient id. */
  patientId: string;
  /** Start (UTC instant). */
  start: IsoInstant;
  /** End (UTC instant). */
  end: IsoInstant;
  /** Queue token (`TOKEN` mode). */
  tokenNo?: number;
  /** Lifecycle status. */
  status: AppointmentStatus;
  /** Booking source. */
  source: AppointmentSource;
  /** Invoice for the consultation. */
  invoiceId: string;
  /** Patient name, for display. */
  patientName?: string;
  /** Doctor name, for display. */
  doctorName?: string;
  /** Department name, for display. */
  departmentName?: string;
  /** Hospital name, for display. */
  hospitalName?: string;
  /** When the patient was checked in (UTC instant). */
  checkedInAt?: IsoInstant;
  /** When the patient was last called to the doctor (UTC instant). */
  calledAt?: IsoInstant;
}

/** Moves an appointment to a slot the caller has just held. */
export interface RescheduleRequest {
  /** Hold on the new slot (same hospital and department). */
  holdId: string;
}

/** Cancels an appointment. */
export interface CancelRequest {
  /** Reason. */
  reason?: string;
}

/** What a cancellation would refund right now. */
export interface CancelPreviewDto {
  /** Appointment id. */
  appointmentId: string;
  /** Whether it is still at least `cancelBeforeHours` before the start. */
  refundable: boolean;
  /** Amount that would be refunded, in paisa (0 when not refundable). */
  refundPaisa: MoneyPaisa;
  /** Hospital refund percent. */
  refundPercent: number;
  /** Hospital cancellation window in hours. */
  cancelBeforeHours: number;
}

/** Outcome of a cancellation. */
export interface CancelResultDto {
  /** The cancelled appointment. */
  appointment: AppointmentDto;
  /** Refund made, if any. */
  refund?: RefundDto;
}

/** Paging for a patient's own appointments. */
export interface MyAppointmentsQuery {
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
  /** `UPCOMING` (default) or `PAST`. */
  when?: AppointmentPeriod;
}

/** Receptionist day list; only departments served by the user's desks. */
export interface DeskAppointmentsQuery {
  /** Nepal local date. */
  date: IsoDate;
  /** Narrow to the departments of one of the user's desks. */
  deskId?: string;
  /** Only this status. */
  status?: AppointmentStatus;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}

/** Filters for department or doctor appointment lists. */
export interface AppointmentQuery {
  /** First Nepal local date (inclusive). */
  from?: IsoDate;
  /** Last Nepal local date (inclusive). */
  to?: IsoDate;
  /** Only this status. */
  status?: AppointmentStatus;
  /** Only this hospital (doctor list across hospitals). */
  hospitalId?: string;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}

/** Filters for the appointments of a whole hospital. */
export interface HospitalAppointmentsQuery {
  /** First Nepal local date (inclusive). */
  from?: IsoDate;
  /** Last Nepal local date (inclusive). */
  to?: IsoDate;
  /** Only this status. */
  status?: AppointmentStatus;
  /** Only this department. */
  departmentId?: string;
  /** Only this doctor. */
  doctorProfileId?: string;
  /** Only this patient. */
  patientId?: string;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}

/** Sets an appointment status, e.g. `NO_SHOW` or `COMPLETED`. */
export interface SetStatusRequest {
  /** New status. */
  status: AppointmentStatus;
}

/** Today's live queue of one assignment. */
export interface QueueStateDto {
  /** Assignment id. */
  assignmentId: string;
  /** Nepal local date. */
  date: IsoDate;
  /** Patient currently called, if any. */
  nowServing?: AppointmentDto;
  /** Checked-in patients waiting, in token / start order. */
  waiting: AppointmentDto[];
}

/** An SMS or WhatsApp message in the outbox. */
export interface NotificationDto {
  /** Notification id. */
  id: string;
  /** Channel. */
  channel: NotificationChannel;
  /** Recipient phone. */
  to: string;
  /** Template key, e.g. `BOOKING_CONFIRMED`. */
  template: string;
  /** Delivery state. */
  status: NotificationStatus;
  /** When it was queued (UTC instant). */
  createdAt: IsoInstant;
  /** Rendered message text. */
  body?: string;
  /** Hospital it concerns. */
  hospitalId?: string;
  /** Appointment it concerns. */
  appointmentId?: string;
}
