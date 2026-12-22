/* Address inputs laid out by the country's address rules (Platform → Countries): line 1, line 2, country, then the
   state / province, district and postal code only where the country uses them (required or optional, with its own
   names), and the city. Server errors are keyed `<field>.street`, `<field>.postalCode`, ... and shown under the input. */
import { ApiError } from '@/api';
import type { AddressDto } from '@/dto';
import { useMemo, type ReactNode } from 'react';
import { worldCountries } from '@/lib/worldCountries';
import { t } from '@/i18n';
import { useCountries } from '@/lib/countries';
import type { AddressPartUse } from '@/dto';
import { DEFAULT_COUNTRY_CODE, GENERIC_ADDRESS, findCountry } from '@/lib/orgRules';
import { bad } from './admin/form';

/** Nepal's seven provinces, offered as suggestions when the country is Nepal. */
const NEPAL_PROVINCES = ['Koshi Province', 'Madhesh Province', 'Bagmati Province', 'Gandaki Province', 'Lumbini Province', 'Karnali Province', 'Sudurpashchim Province'];

/** US states and DC, offered as suggestions when the country is the United States. */
const US_STATES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'District of Columbia', 'Florida',
  'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts',
  'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico',
  'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina',
  'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming',
];

/** Example values shown inside the empty inputs, for countries with their own rules. */
const EXAMPLES: Record<string, { state: string; district: string; city: string }> = {
  NP: { state: 'e.g. Bagmati Province', district: 'e.g. Kathmandu', city: 'e.g. Kathmandu' },
  US: { state: 'e.g. Illinois', district: 'e.g. Sangamon County', city: 'e.g. Springfield' },
  IN: { state: 'e.g. Bihar', district: 'e.g. Patna', city: 'e.g. Patna' },
};

export const EMPTY_ADDRESS: AddressDto = { street: '', line2: '', city: '', district: '', state: '', postalCode: '', country: 'Nepal' };

/** Trims every part; leaves out an empty line 2, district and postal code. */
export const trimAddress = (a: AddressDto): AddressDto => {
  const out: AddressDto = { street: a.street.trim(), city: a.city.trim(), state: a.state.trim(), country: a.country.trim() };
  const line2 = a.line2?.trim();
  const district = a.district?.trim();
  const postalCode = a.postalCode?.trim();
  if (line2) out.line2 = line2;
  if (district) out.district = district;
  if (postalCode) out.postalCode = postalCode;
  return out;
};

/** True when no part except the default country was filled in. */
export const addressBlank = (a: AddressDto): boolean => ![a.street, a.line2, a.city, a.district, a.state, a.postalCode].some((p) => p?.trim());

export default function AddressFields({ field, value, onChange, error, title, basic = false, configuredOnly = false }: {
  /** Request field name, e.g. `address`; also the prefix of the input names. */
  field: string;
  value: AddressDto;
  onChange: (next: AddressDto) => void;
  /** The mutation error, to mark rejected inputs. */
  error: unknown;
  /** Legend text; defaults to "Address". */
  title?: string;
  /** Only line 1, country, State and City, all required and labelled the same for every country (the public onboarding form). */
  basic?: boolean;
  /** Offer only the countries set up under Platform → Countries, not every country in the world. */
  configuredOnly?: boolean;
}) {
  const set = (k: keyof AddressDto) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  const countries = useCountries();
  const config = countries && findCountry(countries, value.country);
  // Every country in the world, or only those set up under Platform → Countries (a saved value not among them is kept).
  const world = useMemo(() => (configuredOnly
    ? (countries ?? []).filter((c) => c.code !== DEFAULT_COUNTRY_CODE).map((c) => ({ code: c.code, name: c.name })).sort((a, b) => a.name.localeCompare(b.name, 'en'))
    : worldCountries()), [configuredOnly, countries]);
  const countryMsg = error instanceof ApiError ? error.fieldErrors?.[`${field}.country`] : undefined;
  const ex = config && !basic ? EXAMPLES[config.code] : undefined;
  const enter = (label: string) => t('address.enterPart', { part: label.toLowerCase() });
  const all = config?.address ?? GENERIC_ADDRESS;
  const rules = basic
    ? { ...all, state: 'REQUIRED' as const, district: 'NOT_USED' as const, postalCode: 'NOT_USED' as const, stateLabel: t('address.stateFixed'), cityLabel: t('address.cityFixed') }
    : all;
  const listId = `${field}-states`;
  const states = config?.code === 'US' ? US_STATES : config?.code === 'NP' ? NEPAL_PROVINCES : undefined;
  const req = <b className="req" aria-hidden="true"> *</b>;
  const opt = <small className="muted"> ({t('org.optional')})</small>;
  const mark = (use: AddressPartUse) => (use === 'REQUIRED' ? req : opt);
  const input = (k: keyof AddressDto, label: ReactNode, span: string, extra: Record<string, string | undefined> = {}) => {
    const msg = error instanceof ApiError ? error.fieldErrors?.[`${field}.${k}`] : undefined;
    return (
      <label className={`field ${span}`} key={k}>
        <span>{label}</span>
        <input className="input" name={`${field}.${k}`} value={value[k] ?? ''} onChange={set(k)} {...extra} {...bad(error, `${field}.${k}`)} />
        {msg && <small className="field-error">{msg}</small>}
      </label>
    );
  };
  // State, district and city share a row; parts the country does not use are left out.
  const parts = [rules.state !== 'NOT_USED', rules.district !== 'NOT_USED', true].filter(Boolean).length;
  const span = parts === 3 ? 'a-third' : parts === 2 ? 'a-half' : 'a-full';
  const street = input('street', <>{t('address.street')}{req}</>, 'a-full', { autoComplete: 'address-line1', placeholder: t('address.streetPlaceholder') });
  return (
    <fieldset className="field address-fields" style={{ border: 0, padding: 0, margin: 0 }} data-address={field}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>{title ?? t('address.title')}</legend>
      <div className="address-grid">
        {!basic && street}
        {!basic && rules.line2 !== 'NOT_USED' && input('line2', t('address.line2'), 'a-full', { autoComplete: 'address-line2', placeholder: t('address.line2Placeholder') })}
        <label className={`field ${basic ? 'a-full' : 'a-half'}`}>
          <span>{t('address.country')}{req}</span>
          <select className="input" name={`${field}.country`} value={value.country} onChange={set('country')} autoComplete="country-name" {...bad(error, `${field}.country`)}>
            {!value.country && <option value="">{t('address.chooseCountry')}</option>}
            {value.country && !world.some((c) => c.name === value.country) && <option value={value.country}>{value.country}</option>}
            {world.map((c) => <option key={c.code} value={c.name}>{c.name}</option>)}
          </select>
          {countryMsg && <small className="field-error">{countryMsg}</small>}
        </label>
        {basic ? null : rules.postalCode !== 'NOT_USED'
          ? input('postalCode', <>{rules.postalCodeLabel}{mark(rules.postalCode)}</>, 'a-half', {
            autoComplete: 'postal-code', maxLength: '10', placeholder: rules.postalCodeExample ? `e.g. ${rules.postalCodeExample}` : enter(rules.postalCodeLabel), inputMode: rules.postalCodePattern?.startsWith('^\\d') || rules.postalCodePattern?.startsWith('^[1-9]') ? 'numeric' : undefined,
          })
          : <span className="a-half" />}
        {rules.state !== 'NOT_USED' && input('state', <>{rules.stateLabel}{mark(rules.state)}</>, span, { autoComplete: 'address-level1', list: states ? listId : undefined, placeholder: ex?.state ?? enter(rules.stateLabel) })}
        {rules.district !== 'NOT_USED' && input('district', <>{rules.districtLabel}{mark(rules.district)}</>, span, { placeholder: ex?.district ?? enter(rules.districtLabel) })}
        {input('city', <>{rules.cityLabel}{req}</>, span, { autoComplete: 'address-level2', placeholder: ex?.city ?? enter(rules.cityLabel) })}
        {/* The onboarding form asks country, state and city first, then the street address. */}
        {basic && street}
      </div>
      {states && <datalist id={listId}>{states.map((p) => <option key={p} value={p} />)}</datalist>}
    </fieldset>
  );
}
