// Subscription periods: end dates from a start and a length in months, days left, and how a length reads.
import { BILLING_FREQUENCIES, type BillingFrequency } from '../dto';
import { nptToday } from './time';

/** Months between two bills. */
export const BILLING_MONTHS: Record<BillingFrequency, number> = { MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, YEARLY: 12 };

/** The billing frequencies that fit a length evenly: 6 months → monthly, quarterly, half-yearly. */
export function billingOptions(months: number): BillingFrequency[] {
  return months > 0 ? BILLING_FREQUENCIES.filter((f) => months % BILLING_MONTHS[f] === 0) : [];
}

/** True for a real calendar date written `YYYY-MM-DD`. */
export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** `date` plus `days` (negative goes back). */
export function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** `date` plus `months` calendar months, clamped to the month's last day (31 Jan + 1 month = 28 or 29 Feb). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = total % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Last day of a subscription of `months` starting on `startsOn`: the day before the same date that many months later. */
export function subscriptionEnd(startsOn: string, months: number): string {
  const next = new Date(`${addMonths(startsOn, months)}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() - 1);
  return next.toISOString().slice(0, 10);
}

/** First day of a subscription of `months` that ends on `endsOn` (the inverse of `subscriptionEnd`). */
export function subscriptionStart(endsOn: string, months: number): string {
  const after = new Date(`${endsOn}T00:00:00Z`);
  after.setUTCDate(after.getUTCDate() + 1);
  return addMonths(after.toISOString().slice(0, 10), -months);
}

/** Whole days from today (Nepal date) to the end date: 0 on the last day, negative once it has ended. */
export function subscriptionDaysLeft(endsOn: string, now: Date = new Date()): number {
  const ms = Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${nptToday(now)}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** `12` → `{ n: 1, unit: 'year' }`, `6` → `{ n: 6, unit: 'month' }`. */
export function durationParts(months: number): { n: number; unit: 'year' | 'month' } {
  return months % 12 === 0 ? { n: months / 12, unit: 'year' } : { n: months, unit: 'month' };
}
