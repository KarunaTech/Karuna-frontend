/* The booking wizard keeps its choices in the URL, so a login detour or a reload returns to the same place. */
export interface BookingParams {
  hospital?: string;
  dept?: string;
  doctor?: string;
  assignment?: string;
  date?: string;
  start?: string;
  concern?: string;
  /** 1 hospital, 2 doctor, 3 date and time. Steps 4 and 5 are never addressable. */
  step?: number;
}

const KEYS = ['hospital', 'dept', 'doctor', 'assignment', 'date', 'start', 'concern'] as const;

export function bookingHref(p: BookingParams): string {
  const step = p.step ?? (p.assignment ? 3 : p.hospital ? 2 : 1);
  const sp = new URLSearchParams();
  for (const k of KEYS) if (p[k]) sp.set(k, p[k] as string);
  sp.set('step', String(step));
  return `/book?${sp.toString()}`;
}

export function parseBooking(query: Record<string, string | string[] | undefined>): Required<Pick<BookingParams, 'step'>> & BookingParams {
  const one = (k: string) => {
    const v = query[k];
    return (Array.isArray(v) ? v[0] : v) || undefined;
  };
  const out: BookingParams = {};
  for (const k of KEYS) out[k] = one(k);
  const raw = Number(one('step'));
  let step = raw >= 1 && raw <= 3 ? raw : out.assignment ? 3 : out.hospital ? 2 : 1;
  if (step >= 2 && !out.hospital) step = 1;
  if (step === 3 && !out.assignment) step = 2;
  return { ...out, step };
}

/** Only same-site paths may be a post-login destination. */
export function safeNext(next: string | string[] | undefined): string | null {
  const v = Array.isArray(next) ? next[0] : next;
  return v && v.startsWith('/') && !v.startsWith('//') ? v : null;
}
