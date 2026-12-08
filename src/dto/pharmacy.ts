import type { InvoiceDto } from './billing';
import type { IsoDate, IsoInstant, MoneyPaisa } from './common';

/** Why stock changed. */
export type StockMovementReason = 'RECEIVE' | 'DISPENSE' | 'ADJUST' | 'EXPIRE';

/** Manual stock change reason. */
export type StockAdjustReason = 'ADJUST' | 'EXPIRE';

/** Medicine order state. */
export type MedicineOrderStatus = 'PENDING' | 'DISPENSED';

/** A medicine in a hospital's catalogue. */
export interface MedicineDto {
  /** Medicine id. */
  id: string;
  /** Hospital id. */
  hospitalId: string;
  /** Name, e.g. Paracetamol. */
  name: string;
  /** Form, e.g. tablet, syrup. */
  form: string;
  /** Strength, e.g. "500 mg". */
  strength: string;
  /** Cannot be dispensed without a prescription line (`PRESCRIPTION_REQUIRED`). */
  prescriptionRequired: boolean;
  /** Price per unit in paisa. */
  pricePaisa: MoneyPaisa;
}

/** Creates a medicine, or updates it when `id` is set. */
export interface SaveMedicineRequest {
  /** Existing medicine id to update. */
  id?: string;
  /** Name. */
  name: string;
  /** Form. */
  form: string;
  /** Strength. */
  strength: string;
  /** Prescription required. */
  prescriptionRequired: boolean;
  /** Price per unit in paisa. */
  pricePaisa: MoneyPaisa;
}

/** A received batch of a medicine. */
export interface StockBatchDto {
  /** Batch id. */
  id: string;
  /** Medicine id. */
  medicineId: string;
  /** Supplier batch number. */
  batchNo: string;
  /** Expiry date. */
  expiry: IsoDate;
  /** Units on hand. */
  qty: number;
}

/** Filters for stock batches. */
export interface BatchQuery {
  /** Only this medicine. */
  medicineId?: string;
  /** Include batches with zero quantity. */
  includeEmpty?: boolean;
}

/** Receives a new batch into stock. */
export interface ReceiveBatchRequest {
  /** Medicine id. */
  medicineId: string;
  /** Supplier batch number. */
  batchNo: string;
  /** Expiry date. */
  expiry: IsoDate;
  /** Units received (> 0). */
  qty: number;
}

/** Corrects stock or writes off expired units. */
export interface AdjustStockRequest {
  /** Change in units (negative to remove). */
  delta: number;
  /** Reason. */
  reason: StockAdjustReason;
  /** Free-text note. */
  note?: string;
}

/** One stock change. */
export interface StockMovementDto {
  /** Movement id. */
  id: string;
  /** Batch id. */
  batchId: string;
  /** Change in units. */
  delta: number;
  /** Reason. */
  reason: StockMovementReason;
  /** When (UTC instant). */
  at: IsoInstant;
  /** User who made the change. */
  byUserId: string;
}

/** Filters for stock movements. */
export interface MovementQuery {
  /** Only this medicine. */
  medicineId?: string;
  /** Only this batch. */
  batchId?: string;
  /** Zero-based page index. */
  page?: number;
  /** Page size. */
  size?: number;
}

/** An order of medicines to dispense, from a prescription or over the counter. */
export interface MedicineOrderDto {
  /** Order id. */
  id: string;
  /** Hospital id. */
  hospitalId: string;
  /** Prescription it came from. */
  prescriptionId?: string;
  /** Patient id. */
  patientId: string;
  /** Medicines and quantities. */
  lines: MedicineOrderLineDto[];
  /** State. */
  status: MedicineOrderStatus;
  /** Invoice created on dispense. */
  invoiceId?: string;
  /** When the order was created (UTC instant). */
  createdAt: IsoInstant;
  /** Patient name, for display. */
  patientName?: string;
}

/** One medicine and quantity. */
export interface MedicineOrderLineDto {
  /** Medicine id. */
  medicineId: string;
  /** Units. */
  qty: number;
}

/** Filters for the medicine order queue. */
export interface MedicineOrderQuery {
  /** Only this state; default `PENDING`. */
  status?: MedicineOrderStatus;
}

/** Sells medicines without an order; `prescriptionRequired` medicines need a prescription. */
export interface DispenseOverCounterRequest {
  /** Registered patient, if known. */
  patientId?: string;
  /** Prescription that covers prescription-only lines. */
  prescriptionId?: string;
  /** Medicines and quantities. */
  lines: MedicineOrderLineDto[];
}

/** Outcome of dispensing: stock taken first-expiry-first-out and a `MEDICINE` invoice. */
export interface DispenseResultDto {
  /** The dispensed order. */
  order: MedicineOrderDto;
  /** Invoice for the medicines. */
  invoice: InvoiceDto;
  /** Which batches the stock was taken from, first-expiry-first. */
  allocations: DispenseAllocationDto[];
}

/** Units taken from one batch while dispensing. */
export interface DispenseAllocationDto {
  /** Batch id. */
  batchId: string;
  /** Supplier batch number. */
  batchNo: string;
  /** Medicine id. */
  medicineId: string;
  /** Batch expiry date. */
  expiry: IsoDate;
  /** Units taken. */
  qty: number;
}
