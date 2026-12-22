// IANA time-zone identifiers: checked and listed with the runtime's Intl data.

/**
 * The identifier as the runtime lists it (case fixed, e.g. `asia/kathmandu` → `Asia/Kathmandu`), or the value as
 * typed when it is a valid alias (`Asia/Katmandu`); undefined when the runtime does not know it.
 */
export function canonicalTimeZone(zone: string | undefined): string | undefined {
  const z = (zone ?? '').trim();
  if (!z || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(z)) return undefined;
  const lower = z.toLowerCase();
  const old = Object.keys(CURRENT).find((x) => x.toLowerCase() === lower);
  if (old) return CURRENT[old];
  const listed = allTimeZones().find((x) => x.toLowerCase() === lower);
  if (listed) return listed;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: z });
    return z;
  } catch {
    return undefined;
  }
}

/** Old names some runtimes still list (CLDR), mapped to the current IANA names. */
const CURRENT: Record<string, string> = {
  'Asia/Katmandu': 'Asia/Kathmandu', 'Asia/Calcutta': 'Asia/Kolkata', 'Asia/Saigon': 'Asia/Ho_Chi_Minh', 'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Dacca': 'Asia/Dhaka', 'Asia/Thimbu': 'Asia/Thimphu', 'Asia/Ulan_Bator': 'Asia/Ulaanbaatar', 'Europe/Kiev': 'Europe/Kyiv',
  'America/Godthab': 'America/Nuuk', 'Atlantic/Faeroe': 'Atlantic/Faroe', 'Pacific/Ponape': 'Pacific/Pohnpei', 'Pacific/Truk': 'Pacific/Chuuk',
  'Pacific/Enderbury': 'Pacific/Kanton', 'America/Buenos_Aires': 'America/Argentina/Buenos_Aires', 'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Louisville': 'America/Kentucky/Louisville', 'Asia/Choibalsan': 'Asia/Ulaanbaatar',
};

let cache: string[] | undefined;

/** Every identifier the runtime knows, under current IANA names, sorted (for pickers). */
export function allTimeZones(): string[] {
  if (cache) return cache;
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  const list = (intl.supportedValuesOf?.('timeZone') ?? []).map((z) => CURRENT[z] ?? z);
  cache = [...new Set([...list, 'UTC'])].sort();
  return cache;
}

/** "Asia/Kathmandu (UTC+05:45)". */
export function timeZoneLabel(zone: string, at = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName');
    const offset = part?.value.replace('GMT', 'UTC') || 'UTC';
    return `${zone} (${offset === 'UTC' ? 'UTC+00:00' : offset})`;
  } catch {
    return zone;
  }
}
