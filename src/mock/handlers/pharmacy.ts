// Mock handlers: medicine catalogue, stock batches and movements, the medicine order queue and dispensing.
// Dispensing is atomic: every check runs before the first write, so a failure leaves the database untouched.
import type {
  AdjustStockRequest,
  BatchQuery,
  DispenseOverCounterRequest,
  DispenseResultDto,
  InvoiceDto,
  InvoiceLineDto,
  MedicineDto,
  MedicineOrderDto,
  MedicineOrderLineDto,
  MedicineOrderQuery,
  MovementQuery,
  ReceiveBatchRequest,
  SaveMedicineRequest,
  StockBatchDto,
  StockMovementDto,
} from '../../dto';
import { nptToday } from '../../lib/time';
import { audit } from '../audit';
import { defineHandler, fail, invalid, requirePositionIn } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import type { MockDb } from '../db';
import { paginate } from '../paging';
import { addInvoiceLines } from './billing';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function medicineOrThrow(db: MockDb, id: string): MedicineDto {
  const med = db.medicines.find((m) => m.id === id);
  if (!med) fail(404, 'NOT_FOUND', 'Medicine not found');
  return med;
}

/** R8: the hospital of a batch comes from its medicine. */
function batchOrThrow(db: MockDb, id: string): { batch: StockBatchDto; medicine: MedicineDto } {
  const batch = db.batches.find((b) => b.id === id);
  if (!batch) fail(404, 'NOT_FOUND', 'Stock batch not found');
  return { batch, medicine: medicineOrThrow(db, batch.medicineId) };
}

function orderOrThrow(db: MockDb, id: string): MedicineOrderDto {
  const order = db.medicineOrders.find((o) => o.id === id);
  if (!order) fail(404, 'NOT_FOUND', 'Medicine order not found');
  return order;
}

const isExpired = (ctx: MockCtx, batch: StockBatchDto) => batch.expiry < nptToday(ctx.now());

function move(ctx: MockCtx, batchId: string, delta: number, reason: StockMovementDto['reason']): StockMovementDto {
  const row: StockMovementDto = { id: uid('mov'), batchId, delta, reason, at: ctx.now().toISOString(), byUserId: ctx.session?.user.id ?? '' };
  ctx.db.movements.push(row);
  return row;
}

function saveMedicine(ctx: MockCtx, hospitalId: string, body: SaveMedicineRequest): MedicineDto {
  requirePositionIn(ctx, hospitalId, 'PHARMACIST');
  const errors: Record<string, string> = {};
  for (const f of ['name', 'form', 'strength'] as const) if (!body?.[f]?.trim()) errors[f] = 'This field is required';
  if (!Number.isInteger(body?.pricePaisa) || body.pricePaisa < 0) errors.pricePaisa = 'Enter a price in whole paisa, 0 or more';
  if (Object.keys(errors).length > 0) invalid(errors);
  const fields = { name: body.name.trim(), form: body.form.trim(), strength: body.strength.trim(), prescriptionRequired: !!body.prescriptionRequired, pricePaisa: body.pricePaisa };
  if (body.id) {
    const med = medicineOrThrow(ctx.db, body.id);
    if (med.hospitalId !== hospitalId) fail(403, 'TENANT_FORBIDDEN', 'This belongs to another hospital');
    Object.assign(med, fields);
    audit(ctx, 'UPDATE', 'Medicine', med.id, undefined, { hospitalId });
    return med;
  }
  const med: MedicineDto = { id: uid('med'), hospitalId, ...fields };
  ctx.db.medicines.push(med);
  audit(ctx, 'CREATE', 'Medicine', med.id, undefined, { hospitalId });
  return med;
}

function listBatches(ctx: MockCtx, hospitalId: string, query?: BatchQuery): StockBatchDto[] {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'PHARMACIST');
  const ids = new Set(ctx.db.medicines.filter((m) => m.hospitalId === hospitalId).map((m) => m.id));
  const withEmpty = (query?.includeEmpty as unknown) === true || (query?.includeEmpty as unknown) === 'true';
  return ctx.db.batches
    .filter((b) => ids.has(b.medicineId))
    .filter((b) => !query?.medicineId || b.medicineId === query.medicineId)
    .filter((b) => withEmpty || b.qty > 0)
    .sort((a, b) => a.expiry.localeCompare(b.expiry) || a.batchNo.localeCompare(b.batchNo));
}

function receiveBatch(ctx: MockCtx, hospitalId: string, body: ReceiveBatchRequest): StockBatchDto {
  requirePositionIn(ctx, hospitalId, 'PHARMACIST');
  const errors: Record<string, string> = {};
  const med = ctx.db.medicines.find((m) => m.id === body?.medicineId);
  if (!med) errors.medicineId = 'Choose a medicine';
  else if (med.hospitalId !== hospitalId) fail(403, 'TENANT_FORBIDDEN', 'This belongs to another hospital');
  if (!body?.batchNo?.trim()) errors.batchNo = 'Batch number is required';
  if (!DATE.test(body?.expiry ?? '')) errors.expiry = 'Enter the expiry date';
  else if (body.expiry < nptToday(ctx.now())) errors.expiry = 'This batch has already expired';
  if (!Number.isInteger(body?.qty) || body.qty <= 0) errors.qty = 'Enter a whole number of units, more than 0';
  if (Object.keys(errors).length > 0) invalid(errors);
  const batch: StockBatchDto = { id: uid('bat'), medicineId: body.medicineId, batchNo: body.batchNo.trim(), expiry: body.expiry, qty: body.qty };
  ctx.db.batches.push(batch);
  move(ctx, batch.id, batch.qty, 'RECEIVE');
  audit(ctx, 'CREATE', 'StockBatch', batch.id, undefined, { hospitalId });
  return batch;
}

function adjustStock(ctx: MockCtx, batchId: string, body: AdjustStockRequest): StockBatchDto {
  const { batch, medicine } = batchOrThrow(ctx.db, batchId);
  requirePositionIn(ctx, medicine.hospitalId, 'PHARMACIST');
  const errors: Record<string, string> = {};
  if (!Number.isInteger(body?.delta) || body.delta === 0) errors.delta = 'Enter a whole number of units, not 0';
  else if (batch.qty + body.delta < 0) errors.delta = 'This would take more units than are on hand';
  if (body?.reason !== 'ADJUST' && body?.reason !== 'EXPIRE') errors.reason = 'Choose a reason';
  if (Object.keys(errors).length > 0) invalid(errors);
  batch.qty += body.delta;
  move(ctx, batch.id, body.delta, body.reason);
  audit(ctx, 'UPDATE', 'StockBatch', batch.id, undefined, { hospitalId: medicine.hospitalId });
  return batch;
}

function movements(ctx: MockCtx, hospitalId: string, query?: MovementQuery) {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'PHARMACIST');
  const meds = new Set(ctx.db.medicines.filter((m) => m.hospitalId === hospitalId).map((m) => m.id));
  const batchIds = new Set(ctx.db.batches.filter((b) => meds.has(b.medicineId) && (!query?.medicineId || b.medicineId === query.medicineId)).map((b) => b.id));
  const rows = ctx.db.movements
    .filter((m) => batchIds.has(m.batchId) && (!query?.batchId || m.batchId === query.batchId))
    .reverse()
    .sort((a, b) => b.at.localeCompare(a.at));
  return paginate(rows, query);
}

function orders(ctx: MockCtx, hospitalId: string, query?: MedicineOrderQuery): MedicineOrderDto[] {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'PHARMACIST');
  const status = query?.status ?? 'PENDING';
  return ctx.db.medicineOrders.filter((o) => o.hospitalId === hospitalId && o.status === status).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Merges repeated medicines and checks every line; returns lines in catalogue terms. */
function checkLines(db: MockDb, hospitalId: string, lines: MedicineOrderLineDto[]): { medicine: MedicineDto; qty: number }[] {
  if (!Array.isArray(lines) || lines.length === 0) invalid({ lines: 'Add at least one medicine' });
  const merged = new Map<string, number>();
  for (const l of lines) {
    if (!Number.isInteger(l?.qty) || l.qty <= 0) invalid({ lines: 'Quantities must be whole numbers, more than 0' });
    merged.set(l.medicineId, (merged.get(l.medicineId) ?? 0) + l.qty);
  }
  return [...merged].map(([id, qty]) => {
    const medicine = db.medicines.find((m) => m.id === id);
    if (!medicine) return invalid({ lines: 'A medicine on this order does not exist' });
    if (medicine.hospitalId !== hospitalId) return fail(403, 'TENANT_FORBIDDEN', 'This belongs to another hospital');
    return { medicine, qty };
  });
}

interface Take {
  batch: StockBatchDto;
  qty: number;
}

/** Plans first-expiry-first stock use without writing; throws VALIDATION when a medicine cannot be covered. */
function planStock(ctx: MockCtx, wanted: { medicine: MedicineDto; qty: number }[]): Take[] {
  const takes: Take[] = [];
  for (const { medicine, qty } of wanted) {
    let left = qty;
    const usable = ctx.db.batches
      .filter((b) => b.medicineId === medicine.id && b.qty > 0 && !isExpired(ctx, b))
      .sort((a, b) => a.expiry.localeCompare(b.expiry) || a.batchNo.localeCompare(b.batchNo));
    for (const batch of usable) {
      if (left === 0) break;
      const n = Math.min(left, batch.qty);
      takes.push({ batch, qty: n });
      left -= n;
    }
    if (left > 0) invalid({ lines: `Not enough usable stock of ${medicine.name} (short by ${left})` });
  }
  return takes;
}

/**
 * Where the medicine lines go: the prescription's appointment invoice (unless that appointment is cancelled or the invoice is VOID),
 * else the patient's open UNPAID invoice that has no appointment at this hospital, else a new one.
 */
function invoiceFor(ctx: MockCtx, hospitalId: string, patientId: string, prescriptionId?: string): { invoice: InvoiceDto; created: boolean } {
  const db = ctx.db;
  const rx = prescriptionId ? db.prescriptions.find((p) => p.id === prescriptionId) : undefined;
  const visit = rx ? db.visits.find((v) => v.id === rx.visitId) : undefined;
  const appt = visit ? db.appointments.find((a) => a.id === visit.appointmentId) : undefined;
  const byAppt = appt && appt.status !== 'CANCELLED' ? db.invoices.find((i) => i.id === appt.invoiceId && i.hospitalId === hospitalId && i.status !== 'VOID') : undefined;
  if (byAppt) return { invoice: byAppt, created: false };
  const open = db.invoices
    .filter((i) => i.hospitalId === hospitalId && i.patientId === patientId && i.status === 'UNPAID' && !i.appointmentId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (open) return { invoice: open, created: false };
  const created: InvoiceDto = { id: uid('inv'), hospitalId, patientId, lines: [], totalPaisa: 0, paidPaisa: 0, status: 'UNPAID', createdAt: ctx.now().toISOString() };
  db.invoices.push(created);
  return { invoice: created, created: true };
}

/** Applies a validated plan: takes stock, writes movements, invoices and audits. */
function commitDispense(ctx: MockCtx, order: MedicineOrderDto, wanted: { medicine: MedicineDto; qty: number }[], takes: Take[], newOrder: boolean): DispenseResultDto {
  for (const t of takes) {
    t.batch.qty -= t.qty;
    move(ctx, t.batch.id, -t.qty, 'DISPENSE');
  }
  const lines: InvoiceLineDto[] = wanted.map(({ medicine, qty }) => ({
    kind: 'MEDICINE',
    refId: medicine.id,
    description: `${medicine.name} ${medicine.strength}`,
    qty,
    unitPaisa: medicine.pricePaisa,
    amountPaisa: qty * medicine.pricePaisa,
  }));
  const { invoice, created } = invoiceFor(ctx, order.hospitalId, order.patientId, order.prescriptionId);
  addInvoiceLines(invoice, lines);
  order.status = 'DISPENSED';
  order.invoiceId = invoice.id;
  if (newOrder) ctx.db.medicineOrders.push(order);
  const extra = { hospitalId: order.hospitalId };
  audit(ctx, newOrder ? 'CREATE' : 'UPDATE', 'MedicineOrder', order.id, order.patientId, extra);
  for (const t of takes) audit(ctx, 'UPDATE', 'StockBatch', t.batch.id, undefined, extra);
  audit(ctx, created ? 'CREATE' : 'UPDATE', 'Invoice', invoice.id, order.patientId, extra);
  const allocations = takes.map((x) => ({ batchId: x.batch.id, batchNo: x.batch.batchNo, medicineId: x.batch.medicineId, expiry: x.batch.expiry, qty: x.qty }));
  return { order, invoice, allocations };
}

function dispense(ctx: MockCtx, orderId: string): DispenseResultDto {
  const order = orderOrThrow(ctx.db, orderId);
  requirePositionIn(ctx, order.hospitalId, 'PHARMACIST');
  if (order.status !== 'PENDING') invalid({ orderId: 'This order has already been dispensed' });
  const wanted = checkLines(ctx.db, order.hospitalId, order.lines);
  const takes = planStock(ctx, wanted);
  return commitDispense(ctx, order, wanted, takes, false);
}

function dispenseOverCounter(ctx: MockCtx, hospitalId: string, body: DispenseOverCounterRequest): DispenseResultDto {
  requirePositionIn(ctx, hospitalId, 'PHARMACIST');
  const wanted = checkLines(ctx.db, hospitalId, body?.lines);
  let prescriptionId: string | undefined;
  if (body.prescriptionId) {
    const rx = ctx.db.prescriptions.find((p) => p.id === body.prescriptionId);
    const visit = rx ? ctx.db.visits.find((v) => v.id === rx.visitId) : undefined;
    if (!rx || !visit) fail(404, 'NOT_FOUND', 'Prescription not found');
    if (visit.hospitalId !== hospitalId) fail(403, 'TENANT_FORBIDDEN', 'This belongs to another hospital');
    if (body.patientId && body.patientId !== visit.patientId) invalid({ prescriptionId: 'This prescription belongs to another patient' });
    prescriptionId = rx.id;
  }
  const covered = new Set(prescriptionId ? ctx.db.prescriptions.find((p) => p.id === prescriptionId)?.lines.map((l) => l.medicineId) : []);
  for (const { medicine } of wanted) {
    if (medicine.prescriptionRequired && !covered.has(medicine.id)) fail(422, 'PRESCRIPTION_REQUIRED', `${medicine.name} needs a prescription`);
  }
  // An invoice always belongs to a patient (InvoiceDto.patientId), so an anonymous sale cannot be billed.
  const patientId = body.patientId ?? (prescriptionId ? ctx.db.visits.find((v) => v.id === ctx.db.prescriptions.find((p) => p.id === prescriptionId)?.visitId)?.patientId : undefined);
  if (!patientId) invalid({ patientId: 'Choose the patient to bill' });
  const patient = ctx.db.patients.find((p) => p.id === patientId);
  if (!patient) fail(404, 'NOT_FOUND', 'Patient not found');
  const takes = planStock(ctx, wanted);
  const order: MedicineOrderDto = {
    id: uid('mo'),
    hospitalId,
    patientId: patient.id,
    lines: wanted.map(({ medicine, qty }) => ({ medicineId: medicine.id, qty })),
    status: 'PENDING',
    createdAt: ctx.now().toISOString(),
    patientName: patient.name,
  };
  if (prescriptionId) order.prescriptionId = prescriptionId;
  return commitDispense(ctx, order, wanted, takes, true);
}

export const pharmacyHandlers = {
  'pharmacy.listMedicines': defineHandler((ctx, req) => {
    requirePositionIn(ctx, req.params.hospitalId, 'PLATFORM_ADMIN', 'PHARMACIST', 'DOCTOR');
    return ctx.db.medicines.filter((m) => m.hospitalId === req.params.hospitalId).sort((a, b) => a.name.localeCompare(b.name));
  }),
  'pharmacy.saveMedicine': defineHandler((ctx, req) => saveMedicine(ctx, req.params.hospitalId, req.body as SaveMedicineRequest)),
  'pharmacy.listBatches': defineHandler((ctx, req) => listBatches(ctx, req.params.hospitalId, req.query as BatchQuery | undefined)),
  'pharmacy.receiveBatch': defineHandler((ctx, req) => receiveBatch(ctx, req.params.hospitalId, req.body as ReceiveBatchRequest)),
  'pharmacy.adjustStock': defineHandler((ctx, req) => adjustStock(ctx, req.params.batchId, req.body as AdjustStockRequest)),
  'pharmacy.movements': defineHandler((ctx, req) => movements(ctx, req.params.hospitalId, req.query as MovementQuery | undefined)),
  'pharmacy.orders': defineHandler((ctx, req) => orders(ctx, req.params.hospitalId, req.query as MedicineOrderQuery | undefined)),
  'pharmacy.dispense': defineHandler((ctx, req) => dispense(ctx, req.params.orderId)),
  'pharmacy.dispenseOverCounter': defineHandler((ctx, req) => dispenseOverCounter(ctx, req.params.hospitalId, req.body as DispenseOverCounterRequest)),
};
