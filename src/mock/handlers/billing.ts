// Mock handlers: invoices, desk/counter payments and refunds. Money is integer paisa.
import type { InvoiceDetailDto, InvoiceDto, InvoiceLineDto, InvoiceQuery, PaymentDto, RecordPaymentRequest, RefundDto, RefundRequest, Position } from '../../dto';
import { nptDate } from '../../lib/time';
import { audit } from '../audit';
import { defineHandler, fail, invalid, requirePositionIn } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import type { MockDb } from '../db';
import { paginate } from '../paging';

const METHODS = ['ESEWA', 'KHALTI', 'FONEPAY', 'CASH'];

function invoiceOrThrow(db: MockDb, id: string): InvoiceDto {
  const invoice = db.invoices.find((i) => i.id === id);
  if (!invoice) fail(404, 'NOT_FOUND', 'Invoice not found');
  return invoice;
}

/** R8: the hospital comes from the invoice. Patients may read only their own invoices. */
function requireInvoiceAccess(ctx: MockCtx, invoice: InvoiceDto, ...positions: Position[]): void {
  if (ctx.user?.kind === 'PATIENT') {
    if (invoice.patientId !== ctx.user.id) fail(403, 'FORBIDDEN', 'This is not your invoice');
    return;
  }
  requirePositionIn(ctx, invoice.hospitalId, ...positions);
}

/** The patient's current name is joined when reading, never stored. */
function withPatientName(db: MockDb, invoice: InvoiceDto): InvoiceDto {
  const patientName = db.patients.find((p) => p.id === invoice.patientId)?.name;
  return patientName ? { ...invoice, patientName } : invoice;
}

function detail(db: MockDb, invoice: InvoiceDto): InvoiceDetailDto {
  const payments = db.payments.filter((p) => p.invoiceId === invoice.id);
  const ids = new Set(payments.map((p) => p.id));
  return { invoice: withPatientName(db, invoice), payments, refunds: db.refunds.filter((r) => ids.has(r.paymentId)) };
}

/** What is left to refund of a payment. */
export function refundable(db: MockDb, payment: PaymentDto): number {
  return payment.amountPaisa - db.refunds.filter((r) => r.paymentId === payment.id).reduce((s, r) => s + r.amountPaisa, 0);
}

/** Adds lines to an invoice and recomputes the total (integer paisa) and the status; a balance left reopens it as UNPAID. */
export function addInvoiceLines(invoice: InvoiceDto, lines: InvoiceLineDto[]): void {
  if (invoice.status === 'VOID') invalid({ invoiceId: 'This invoice is void' });
  invoice.lines.push(...lines);
  invoice.totalPaisa = invoice.lines.reduce((sum, l) => sum + l.amountPaisa, 0);
  if (invoice.paidPaisa < invoice.totalPaisa) invoice.status = 'UNPAID';
  else if (invoice.status === 'UNPAID') invoice.status = 'PAID';
}

/** Refunds `amount` of `payment` and updates the invoice. The caller has validated the amount. */
export function applyRefund(ctx: MockCtx, invoice: InvoiceDto, payment: PaymentDto, amount: number, reason: string): RefundDto {
  const refund: RefundDto = { id: uid('rf'), paymentId: payment.id, amountPaisa: amount, reason, at: ctx.now().toISOString() };
  ctx.db.refunds.push(refund);
  invoice.paidPaisa -= amount;
  invoice.status = invoice.paidPaisa === 0 ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
  audit(ctx, 'CREATE', 'Refund', refund.id, invoice.patientId, { hospitalId: invoice.hospitalId });
  return refund;
}

function recordPayment(ctx: MockCtx, invoiceId: string, body: RecordPaymentRequest): InvoiceDetailDto {
  const invoice = invoiceOrThrow(ctx.db, invoiceId);
  requirePositionIn(ctx, invoice.hospitalId, 'RECEPTIONIST', 'PHARMACIST');
  const errors: Record<string, string> = {};
  if (!METHODS.includes(body?.method)) errors.method = 'Choose a payment method';
  const balance = invoice.totalPaisa - invoice.paidPaisa;
  if (!Number.isInteger(body?.amountPaisa) || body.amountPaisa <= 0) errors.amountPaisa = 'Enter an amount in whole paisa, more than 0';
  else if (body.amountPaisa > balance) errors.amountPaisa = 'This is more than the outstanding balance';
  if (Object.keys(errors).length > 0) invalid(errors);
  if (invoice.status !== 'UNPAID') invalid({ invoiceId: 'This invoice has no outstanding balance' });
  const appt = invoice.appointmentId ? ctx.db.appointments.find((a) => a.id === invoice.appointmentId) : undefined;
  if (appt?.status === 'CANCELLED') invalid({ invoiceId: 'The appointment is cancelled' });

  const payment: PaymentDto = { id: uid('pay'), invoiceId, method: body.method, amountPaisa: body.amountPaisa, status: 'SUCCESS', at: ctx.now().toISOString() };
  if (body.providerRef?.trim()) payment.providerRef = body.providerRef.trim();
  ctx.db.payments.push(payment);
  invoice.paidPaisa += payment.amountPaisa;
  if (invoice.paidPaisa >= invoice.totalPaisa) invoice.status = 'PAID';
  audit(ctx, 'CREATE', 'Payment', payment.id, invoice.patientId, { hospitalId: invoice.hospitalId });
  return detail(ctx.db, invoice);
}

function refund(ctx: MockCtx, invoiceId: string, body: RefundRequest): InvoiceDetailDto {
  const invoice = invoiceOrThrow(ctx.db, invoiceId);
  requirePositionIn(ctx, invoice.hospitalId, 'CLIENT_ADMIN', 'RECEPTIONIST');
  const payment = ctx.db.payments.find((p) => p.id === body?.paymentId && p.invoiceId === invoiceId);
  if (!payment) fail(404, 'NOT_FOUND', 'Payment not found on this invoice');
  const errors: Record<string, string> = {};
  const left = Math.min(refundable(ctx.db, payment), invoice.paidPaisa);
  if (!Number.isInteger(body.amountPaisa) || body.amountPaisa <= 0) errors.amountPaisa = 'Enter an amount in whole paisa, more than 0';
  else if (body.amountPaisa > left) errors.amountPaisa = 'This is more than what was paid and not yet refunded';
  if (!body.reason?.trim()) errors.reason = 'Reason is required';
  if (Object.keys(errors).length > 0) invalid(errors);
  applyRefund(ctx, invoice, payment, body.amountPaisa, body.reason.trim());
  return detail(ctx.db, invoice);
}

function listInvoices(ctx: MockCtx, hospitalId: string, query?: InvoiceQuery) {
  requirePositionIn(ctx, hospitalId, 'PLATFORM_ADMIN', 'CLIENT_ADMIN', 'RECEPTIONIST', 'PHARMACIST');
  const rows = ctx.db.invoices
    .filter((i) => i.hospitalId === hospitalId)
    .filter((i) => !query?.status || i.status === query.status)
    .filter((i) => !query?.patientId || i.patientId === query.patientId)
    .filter((i) => !query?.from || nptDate(i.createdAt) >= query.from)
    .filter((i) => !query?.to || nptDate(i.createdAt) <= query.to)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const page = paginate(rows, query);
  return { ...page, items: page.items.map((i) => withPatientName(ctx.db, i)) };
}

export const billingHandlers = {
  'billing.getInvoice': defineHandler((ctx, req) => {
    const invoice = invoiceOrThrow(ctx.db, req.params.invoiceId);
    requireInvoiceAccess(ctx, invoice, 'PLATFORM_ADMIN', 'CLIENT_ADMIN', 'RECEPTIONIST', 'PHARMACIST');
    return detail(ctx.db, invoice);
  }),
  'billing.listInvoices': defineHandler((ctx, req) => listInvoices(ctx, req.params.hospitalId, req.query as InvoiceQuery | undefined)),
  'billing.recordPayment': defineHandler((ctx, req) => recordPayment(ctx, req.params.invoiceId, req.body as RecordPaymentRequest)),
  'billing.refund': defineHandler((ctx, req) => refund(ctx, req.params.invoiceId, req.body as RefundRequest)),
};
