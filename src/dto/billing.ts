import type { IsoDate, IsoInstant, MoneyPaisa } from './common';

/** Invoice payment state. VOID: the appointment was cancelled with nothing paid; a VOID invoice takes no new lines and cannot be paid. */
export type InvoiceStatus = 'UNPAID' | 'PAID' | 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'VOID';

/** What an invoice line charges for. */
export type InvoiceLineKind = 'CONSULTATION' | 'LAB' | 'MEDICINE';

/** Payment method. Wallets are simulated in Phase 1. */
export type PaymentMethod = 'ESEWA' | 'KHALTI' | 'FONEPAY' | 'CASH';

/** Outcome of a payment attempt. */
export type PaymentStatus = 'SUCCESS' | 'FAILED';

/** A patient invoice in one hospital. */
export interface InvoiceDto {
  /** Invoice id. */
  id: string;
  /** Hospital id. */
  hospitalId: string;
  /** Patient id. */
  patientId: string;
  /** Charged lines. */
  lines: InvoiceLineDto[];
  /** Sum of line amounts, in paisa. */
  totalPaisa: MoneyPaisa;
  /** Successful payments minus refunds, in paisa. */
  paidPaisa: MoneyPaisa;
  /** Payment state. */
  status: InvoiceStatus;
  /** When the invoice was created (UTC instant). */
  createdAt: IsoInstant;
  /** Appointment the invoice belongs to. */
  appointmentId?: string;
  /** Patient name, for display (filled in when reading). */
  patientName?: string;
}

/** One charged item. */
export interface InvoiceLineDto {
  /** Kind of charge. */
  kind: InvoiceLineKind;
  /** Id of the appointment, lab order or medicine the line is for. */
  refId: string;
  /** Text printed on the invoice. */
  description: string;
  /** Quantity. */
  qty: number;
  /** Unit price in paisa. */
  unitPaisa: MoneyPaisa;
  /** `qty × unitPaisa`, in paisa. */
  amountPaisa: MoneyPaisa;
}

/** How the patient pays. */
export interface PaymentIntentRequest {
  /** Payment method. */
  method: PaymentMethod;
}

/** A payment against an invoice. */
export interface PaymentDto {
  /** Payment id. */
  id: string;
  /** Invoice id. */
  invoiceId: string;
  /** Method used. */
  method: PaymentMethod;
  /** Amount in paisa. */
  amountPaisa: MoneyPaisa;
  /** Outcome. */
  status: PaymentStatus;
  /** Wallet transaction reference. */
  providerRef?: string;
  /** When it was paid (UTC instant). */
  at: IsoInstant;
}

/** A refund of (part of) a payment. */
export interface RefundDto {
  /** Refund id. */
  id: string;
  /** Payment refunded. */
  paymentId: string;
  /** Amount in paisa. */
  amountPaisa: MoneyPaisa;
  /** Reason. */
  reason: string;
  /** When it was refunded (UTC instant). */
  at: IsoInstant;
}

/** Invoice with its payments and refunds, for the invoice screen and print. */
export interface InvoiceDetailDto {
  /** The invoice. */
  invoice: InvoiceDto;
  /** Payments made. */
  payments: PaymentDto[];
  /** Refunds made. */
  refunds: RefundDto[];
}

/** Records a payment taken at a desk or pharmacy counter. */
export interface RecordPaymentRequest {
  /** Payment method (usually `CASH`). */
  method: PaymentMethod;
  /** Amount in paisa; at most the outstanding balance. */
  amountPaisa: MoneyPaisa;
  /** Wallet transaction reference. */
  providerRef?: string;
}

/** Refunds part or all of a payment. */
export interface RefundRequest {
  /** Payment to refund. */
  paymentId: string;
  /** Amount in paisa; at most what is left of that payment. */
  amountPaisa: MoneyPaisa;
  /** Reason. */
  reason: string;
}

/** Filters for the invoice list. */
export interface InvoiceQuery {
  /** Only this status. */
  status?: InvoiceStatus;
  /** Only this patient. */
  patientId?: string;
  /** First Nepal local date (inclusive). */
  from?: IsoDate;
  /** Last Nepal local date (inclusive). */
  to?: IsoDate;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}
