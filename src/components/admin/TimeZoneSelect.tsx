/* Time-zone picker with standard IANA identifiers: the address country's zones first, then every other zone. */
import { useMemo } from 'react';
import { t } from '@/i18n';
import { allTimeZones, timeZoneLabel } from '@/lib/timezones';

export default function TimeZoneSelect({ name, value, onChange, countryZones, countryName, invalid }: {
  name: string;
  value: string;
  onChange: (zone: string) => void;
  /** The country's zones (from its configuration), shown first. */
  countryZones: readonly string[];
  countryName?: string;
  invalid?: Record<string, unknown>;
}) {
  const key = countryZones.join(',');
  // Labels (with the UTC offset) are built once per country: there are about 400 zones.
  const { own, others } = useMemo(() => {
    const now = new Date();
    const zones = key ? key.split(',') : [];
    const label = (z: string) => ({ z, label: timeZoneLabel(z, now) });
    return { own: zones.map(label), others: allTimeZones().filter((z) => !zones.includes(z)).map(label) };
  }, [key]);
  return (
    <select className="input" name={name} value={value} onChange={(e) => onChange(e.target.value)} {...invalid}>
      {!value && <option value="">{t('org.choose')}</option>}
      {value && ![...own, ...others].some((o) => o.z === value) && <option value={value}>{value}</option>}
      {own.length > 0 && (
        <optgroup label={countryName ?? ''}>
          {own.map((o) => <option key={o.z} value={o.z}>{o.label}</option>)}
        </optgroup>
      )}
      <optgroup label={t('org.allTimeZones')}>
        {others.map((o) => <option key={o.z} value={o.z}>{o.label}</option>)}
      </optgroup>
    </select>
  );
}
