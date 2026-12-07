import NepaliDate from 'nepali-date-converter';
import type { Weekday } from '../dto';

/** Nepal Time is UTC+05:45. All math is on UTC values, never the browser timezone. */
export const NPT_OFFSET_MIN = 345;

const BS_MONTHS = ['Baisakh', 'Jestha', 'Asar', 'Shrawan', 'Bhadra', 'Asoj', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'];
const AD_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n: number) => String(n).padStart(2, '0');

/** A Date whose UTC fields read as Nepal wall-clock time. */
function nptShift(instant: string | Date): Date {
  const ms = (instant instanceof Date ? instant : new Date(instant)).getTime();
  if (Number.isNaN(ms)) throw new Error(`Invalid instant: ${String(instant)}`);
  return new Date(ms + NPT_OFFSET_MIN * 60000);
}

export function nptDate(instant: string): string {
  const d = nptShift(instant);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function nptTime(instant: string): string {
  const d = nptShift(instant);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${pad(d.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
}

export function nptToday(now: Date = new Date()): string {
  return nptDate(now.toISOString());
}

export function instantFromNpt(date: string, hhmm: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const ms = Date.UTC(y, m - 1, d, hh, mm) - NPT_OFFSET_MIN * 60000;
  if (Number.isNaN(ms)) throw new Error(`Invalid Nepal date/time: ${date} ${hhmm}`);
  return new Date(ms).toISOString();
}

export function formatBs(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  // The converter reads local date fields, so build the Date from local components.
  const bs = new NepaliDate(new Date(y, m - 1, d));
  return `${bs.getYear()} ${BS_MONTHS[bs.getMonth()]} ${bs.getDate()}`;
}

export function formatDateBoth(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${formatBs(date)} (${d} ${AD_MONTHS[m - 1]} ${y})`;
}

const WEEKDAYS: Weekday[] = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

/** Day of week of a Nepal calendar date (`YYYY-MM-DD`); pure date arithmetic, never the browser timezone. */
export function nptWeekday(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d);
  if (Number.isNaN(ms)) throw new Error(`Invalid Nepal date: ${date}`);
  return WEEKDAYS[new Date(ms).getUTCDay()];
}

/** The Nepal date `n` days after (or before, if negative) a Nepal date. */
export function addDaysNpt(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** `14:30` -> `2:30 PM`. */
export function formatLocalTime(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h % 24 < 12 ? 'AM' : 'PM'}`;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Short parts of a Nepal date for date chips and compact labels. */
export function dateParts(date: string): { dow: string; day: number; mon: string } {
  const [y, m, d] = date.split('-').map(Number);
  return { dow: WEEKDAY_SHORT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()], day: d, mon: AD_MONTHS[m - 1] };
}

/** `Wed, 9 Dec` for a Nepal date. */
export function formatDateShort(date: string): string {
  const p = dateParts(date);
  return `${p.dow}, ${p.day} ${p.mon}`;
}

/** Minutes after Nepal midnight of an instant. */
export function nptMinutes(instant: string): number {
  const d = nptShift(instant);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
