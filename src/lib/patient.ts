/* Text helpers for the patient screens (anything that needs t()). */
import type { WeeklyScheduleDto, Weekday } from '@/dto';
import { t } from '@/i18n';
import { addDaysNpt, dateParts, formatDateShort, formatLocalTime } from './time';

const ORDER: Weekday[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const SHORT: Record<Weekday, string> = {
  MONDAY: 'Mon', TUESDAY: 'Tue', WEDNESDAY: 'Wed', THURSDAY: 'Thu', FRIDAY: 'Fri', SATURDAY: 'Sat', SUNDAY: 'Sun',
};

/** Today / Tomorrow / Yesterday, otherwise `Wed, 9 Dec`. */
export function relDay(date: string, today: string): string {
  if (date === today) return t('day.today');
  if (date === addDaysNpt(today, 1)) return t('day.tomorrow');
  if (date === addDaysNpt(today, -1)) return t('day.yesterday');
  return formatDateShort(date);
}

/** Short weekday for a date chip, `Today` for today. */
export function chipDow(date: string, today: string): string {
  return date === today ? t('day.today') : dateParts(date).dow;
}

/** `Mon – Fri · 9:00 AM – 1:00 PM` for a weekly schedule. */
export function scheduleText(schedule: WeeklyScheduleDto): string {
  const days = ORDER.filter((d) => schedule.days.some((x) => x.weekday === d && x.sessions.length > 0));
  if (days.length === 0) return t('schedule.none');
  const idx = days.map((d) => ORDER.indexOf(d));
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  const dayText = days.length === 7 ? t('schedule.everyDay')
    : days.length > 2 && contiguous ? `${SHORT[days[0]]} – ${SHORT[days[days.length - 1]]}`
      : days.map((d) => SHORT[d]).join(', ');
  const sessions = [...new Set(schedule.days.flatMap((d) => d.sessions.map((s) => `${formatLocalTime(s.start)} – ${formatLocalTime(s.end)}`)))];
  return `${dayText} · ${sessions.join(', ')}`;
}

export const initials = (name: string) =>
  name.replace(/^Dr\.?\s*/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
