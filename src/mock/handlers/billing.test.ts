import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, setAuthToken } from '../../api/client';
import { instantFromNpt } from '../../lib/time';
import { loadDb } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';

beforeEach(() => {
  setupMock();
  globalThis.__karunNow = () => new Date('2026-12-06T00:00:00.000Z');
});
afterEach(() => {
  globalThis.__karunNow = undefined;
});

async function bookCash(): Promise<{ invoiceId: string; appointmentId: string }> {
  await loginAs('ktm.desk1');
  const hold = await api.booking.createHold({ assignmentId: 'as-shrestha-1', start: instantFromNpt('2026-12-07', '10:00'), patientId: 'pt-1' });
  const res = await api.booking.confirm({ holdId: hold.id, payment: { method: 'CASH' } });
  return { invoiceId: res.invoice.id, appointmentId: res.appointment.id };
}

describe('billing', () => {
  it('invoice total is the sum of its lines and the detail lists payments', async () => {
    const { invoiceId } = await bookCash();
    const d = await api.billing.getInvoice({ invoiceId });
    expect(d.invoice.totalPaisa).toBe(d.invoice.lines.reduce((s, l) => s + l.amountPaisa, 0));
    expect(d.payments).toEqual([]);
    // a seeded invoice with a lab line too
    const seeded = loadDb().invoices.find((i) => i.lines.length > 1)!;
    await loginAs(`${seeded.hospitalId.replace('hos-', '')}.desk1`);
    const sd = await api.billing.getInvoice({ invoiceId: seeded.id });
    expect(sd.invoice.totalPaisa).toBe(sd.invoice.lines.reduce((s, l) => s + l.amountPaisa, 0));
  });

  it('records partial payments up to the balance and rejects overpayment', async () => {
    const { invoiceId } = await bookCash();
    expect((await errorOf(() => api.billing.recordPayment({ invoiceId }, { method: 'CASH', amountPaisa: 150001 }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.billing.recordPayment({ invoiceId }, { method: 'CASH', amountPaisa: 0 }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.billing.recordPayment({ invoiceId }, { method: 'CASH', amountPaisa: 10.5 }))).code).toBe('VALIDATION');
    const half = await api.billing.recordPayment({ invoiceId }, { method: 'CASH', amountPaisa: 50000 });
    expect(half.invoice).toMatchObject({ status: 'UNPAID', paidPaisa: 50000 });
    const full = await api.billing.recordPayment({ invoiceId }, { method: 'FONEPAY', amountPaisa: 100000, providerRef: 'FP1' });
    expect(full.invoice).toMatchObject({ status: 'PAID', paidPaisa: 150000 });
    expect((await errorOf(() => api.billing.recordPayment({ invoiceId }, { method: 'CASH', amountPaisa: 1 }))).code).toBe('VALIDATION');
    expect(loadDb().auditLogs.filter((a) => a.entity === 'Payment')).toHaveLength(2);
  });

  it('refund larger than paid is VALIDATION; a valid refund updates the invoice', async () => {
    const { invoiceId } = await bookCash();
    const paid = await api.billing.recordPayment({ invoiceId }, { method: 'CASH', amountPaisa: 150000 });
    const paymentId = paid.payments[0].id;
    expect((await errorOf(() => api.billing.refund({ invoiceId }, { paymentId, amountPaisa: 150001, reason: 'x' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.billing.refund({ invoiceId }, { paymentId, amountPaisa: 100, reason: ' ' }))).code).toBe('VALIDATION');
    expect((await errorOf(() => api.billing.refund({ invoiceId }, { paymentId: 'nope', amountPaisa: 100, reason: 'x' }))).code).toBe('NOT_FOUND');
    const part = await api.billing.refund({ invoiceId }, { paymentId, amountPaisa: 50000, reason: 'Goodwill' });
    expect(part.invoice).toMatchObject({ status: 'PARTIALLY_REFUNDED', paidPaisa: 100000 });
    expect((await errorOf(() => api.billing.refund({ invoiceId }, { paymentId, amountPaisa: 100001, reason: 'x' }))).code).toBe('VALIDATION');
    const rest = await api.billing.refund({ invoiceId }, { paymentId, amountPaisa: 100000, reason: 'Rest' });
    expect(rest.invoice).toMatchObject({ status: 'REFUNDED', paidPaisa: 0 });
    expect(rest.refunds).toHaveLength(2);
    expect(loadDb().auditLogs.filter((a) => a.entity === 'Refund')).toHaveLength(2);
  });

  it('lists invoices of the hospital with filters and tenant scope', async () => {
    const { invoiceId } = await bookCash();
    const page = await api.billing.listInvoices({ hospitalId: 'hos-ktm' }, { status: 'UNPAID' });
    expect(page.items.map((i) => i.id)).toEqual([invoiceId]);
    const all = await api.billing.listInvoices({ hospitalId: 'hos-ktm' }, { size: 2 });
    expect(all.items).toHaveLength(2);
    expect(all.total).toBeGreaterThan(2);
    expect((await api.billing.listInvoices({ hospitalId: 'hos-ktm' }, { patientId: 'pt-1' })).items.every((i) => i.patientId === 'pt-1')).toBe(true);
    expect((await errorOf(() => api.billing.listInvoices({ hospitalId: 'hos-ltp' }))).code).toBe('TENANT_FORBIDDEN');
    await loginAs('ktm.admin');
    expect((await api.billing.listInvoices({ hospitalId: 'hos-ktm' })).total).toBeGreaterThan(0);
  });

  it('patients read only their own invoices; other hospitals are TENANT_FORBIDDEN', async () => {
    const { invoiceId } = await bookCash();
    const s = await api.auth.patientVerifyOtp({ phone: '9851100002', otp: '123456' });
    setAuthToken(s.token);
    expect((await errorOf(() => api.billing.getInvoice({ invoiceId }))).code).toBe('FORBIDDEN');
    const s1 = await api.auth.patientVerifyOtp({ phone: '9841100001', otp: '123456' });
    setAuthToken(s1.token);
    expect((await api.billing.getInvoice({ invoiceId })).invoice.id).toBe(invoiceId);
    await loginAs('ltp.desk1');
    expect((await errorOf(() => api.billing.getInvoice({ invoiceId }))).code).toBe('TENANT_FORBIDDEN');
  });

  it('a patient cannot record a payment or refund on their own invoice', async () => {
    const { invoiceId } = await bookCash();
    const s1 = await api.auth.patientVerifyOtp({ phone: '9841100001', otp: '123456' });
    setAuthToken(s1.token);
    expect((await errorOf(() => api.billing.recordPayment({ invoiceId }, { method: 'CASH', amountPaisa: 150000 }))).code).toBe('FORBIDDEN');
    const payId = loadDb().payments[0].id;
    const own = loadDb().invoices.find((i) => i.patientId === 'pt-1' && i.status === 'PAID')!;
    expect((await errorOf(() => api.billing.refund({ invoiceId: own.id }, { paymentId: payId, amountPaisa: 100, reason: 'x' }))).code).toBe('FORBIDDEN');
    expect(loadDb().invoices.find((i) => i.id === invoiceId)!.status).toBe('UNPAID');
  });
});
