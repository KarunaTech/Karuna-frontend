import { addDays, parseISO, today } from './store';
import type { Session, Source, Status } from './types';

export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function fmtDate(iso: string, style: 'long' | 'short' = 'long') {
  const d = parseISO(iso);
  if (style === 'short') return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function relDate(iso: string) {
  if (iso === today()) return 'Today';
  if (iso === addDays(today(), 1)) return 'Tomorrow';
  if (iso === addDays(today(), -1)) return 'Yesterday';
  return fmtDate(iso, 'short');
}

export function fmtTime(t: string) {
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

export const fmtStamp = (ms: number) =>
  new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export const fmtDays = (days: number[]) => {
  const s = [...days].sort();
  if (s.length === 7) return 'Every day';
  if (s.join() === '1,2,3,4,5') return 'Mon – Fri';
  if (s.join() === '1,2,3,4,5,6') return 'Mon – Sat';
  return s.map((d) => DAY_SHORT[d]).join(', ');
};
export const fmtSessions = (sessions: Session[]) => sessions.map((x) => `${fmtTime(x.start)} – ${fmtTime(x.end)}`).join(', ');

export const STATUS: Record<Status, { label: string; cls: string }> = {
  booked: { label: 'Booked', cls: 'b-blue' },
  'checked-in': { label: 'Waiting', cls: 'b-amber' },
  'in-consultation': { label: 'With doctor', cls: 'b-purple' },
  completed: { label: 'Completed', cls: 'b-green' },
  cancelled: { label: 'Cancelled', cls: 'b-gray' },
  'no-show': { label: 'No-show', cls: 'b-red' },
};
export const SOURCE: Record<Source, string> = { online: 'Online', 'walk-in': 'Walk-in', phone: 'Phone' };

export const initials = (name: string) =>
  name.replace(/^Dr\.?\s*/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

/** Parse "09:00-13:00, 16:00-19:00" into [{start,end}] */
export function parseSessions(text: string): Session[] {
  const t2m = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };
  const parts = String(text || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) throw new Error('Enter at least one session, e.g. 09:00-13:00');
  const out = parts.map((p) => {
    const m = p.match(/^(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})$/);
    if (!m) throw new Error(`"${p}" is not a valid session. Use HH:MM-HH:MM (24-hour).`);
    const start = `${m[1].padStart(2, '0')}:${m[2]}`;
    const end = `${m[3].padStart(2, '0')}:${m[4]}`;
    if (+m[1] > 23 || +m[3] > 24 || +m[2] > 59 || +m[4] > 59) throw new Error(`"${p}" has an invalid time.`);
    if (t2m(end) <= t2m(start)) throw new Error(`Session "${p}" must end after it starts.`);
    return { start, end };
  });
  out.sort((a, b) => a.start.localeCompare(b.start));
  for (let i = 1; i < out.length; i++) {
    if (t2m(out[i].start) < t2m(out[i - 1].end)) throw new Error('Sessions overlap.');
  }
  return out;
}
export const sessionsToText = (sessions: Session[]) => sessions.map((s) => `${s.start}-${s.end}`).join(', ');

/** Read a form's fields into a plain object of strings. */
export const formData = (form: HTMLFormElement) =>
  Object.fromEntries([...new FormData(form).entries()].map(([k, v]) => [k, String(v)])) as Record<string, string>;
