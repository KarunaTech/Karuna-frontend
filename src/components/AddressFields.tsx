/* Country, state/province, city and street inputs for an AddressDto. Server errors are keyed `<field>.country`, `<field>.state`, ... */
import type { AddressDto } from '@/dto';
import { t } from '@/i18n';
import { bad } from './admin/form';

/** Nepal's seven provinces, offered as suggestions when the country is Nepal. */
const NEPAL_PROVINCES = ['Koshi Province', 'Madhesh Province', 'Bagmati Province', 'Gandaki Province', 'Lumbini Province', 'Karnali Province', 'Sudurpashchim Province'];

export const EMPTY_ADDRESS: AddressDto = { country: 'Nepal', state: '', city: '', street: '' };

/** Trims every part. */
export const trimAddress = (a: AddressDto): AddressDto => ({ country: a.country.trim(), state: a.state.trim(), city: a.city.trim(), street: a.street.trim() });

/** True when no part except the default country was filled in. */
export const addressBlank = (a: AddressDto): boolean => !a.state.trim() && !a.city.trim() && !a.street.trim();

export default function AddressFields({ field, value, onChange, error, title }: {
  /** Request field name, e.g. `address`; also the prefix of the input names. */
  field: string;
  value: AddressDto;
  onChange: (next: AddressDto) => void;
  /** The mutation error, to mark rejected inputs. */
  error: unknown;
  /** Legend text; defaults to "Address". */
  title?: string;
}) {
  const set = (k: keyof AddressDto) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  const listId = `${field}-provinces`;
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }} data-address={field}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>{title ?? t('address.title')}</legend>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <label className="field"><span>{t('address.country')}</span>
          <input className="input" name={`${field}.country`} value={value.country} onChange={set('country')} autoComplete="country-name" {...bad(error, `${field}.country`)} />
        </label>
        <label className="field"><span>{t('address.state')}</span>
          <input className="input" name={`${field}.state`} value={value.state} onChange={set('state')} list={value.country.trim().toLowerCase() === 'nepal' ? listId : undefined} autoComplete="address-level1" {...bad(error, `${field}.state`)} />
        </label>
        <label className="field"><span>{t('address.city')}</span>
          <input className="input" name={`${field}.city`} value={value.city} onChange={set('city')} autoComplete="address-level2" {...bad(error, `${field}.city`)} />
        </label>
        <label className="field"><span>{t('address.street')}</span>
          <input className="input" name={`${field}.street`} value={value.street} onChange={set('street')} autoComplete="street-address" {...bad(error, `${field}.street`)} />
        </label>
      </div>
      <datalist id={listId}>{NEPAL_PROVINCES.map((p) => <option key={p} value={p} />)}</datalist>
    </fieldset>
  );
}
