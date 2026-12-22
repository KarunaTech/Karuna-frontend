// Validation of addresses, contact persons and emails, shared by the hospital, staff and patient handlers.
import type { AddressDto, ContactPersonDto, CountryConfigDto } from '../dto';
import { checkPostalCode, findCountry } from '../lib/orgRules';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+\-\s]{7,15}$/;

const norm = (s: unknown) => (typeof s === 'string' ? s.trim() : '');

export function isEmail(s: string): boolean {
  return EMAIL.test(s);
}

/** Checks a required email; adds `errors[key]` and returns the trimmed, lower-cased value. */
export function checkEmail(value: unknown, key: string, errors: Record<string, string>): string {
  const email = norm(value).toLowerCase();
  if (!email) errors[key] = 'Email is required';
  else if (!isEmail(email)) errors[key] = 'Enter a valid email address';
  return email;
}

/**
 * Checks an address against its country's rules (`CountryConfigDto.address`): line 1, city and country always
 * required, line 2 optional or not used (then dropped); state, district and postal code required, optional or not used (then dropped) as the
 * country says, the postal code in the country's format. Errors go to `<key>.street`, `<key>.district`, ...
 */
export function checkAddress(value: AddressDto | undefined, key: string, errors: Record<string, string>, countries: readonly CountryConfigDto[]): AddressDto {
  const out: AddressDto = { country: norm(value?.country), state: '', city: norm(value?.city), street: norm(value?.street) };
  for (const part of ['street', 'city', 'country'] as const) if (!out[part]) errors[`${key}.${part}`] = 'This field is required';
  const rules = findCountry(countries, out.country).address;
  const line2 = norm(value?.line2);
  if (line2 && rules.line2 !== 'NOT_USED') out.line2 = line2;
  const state = norm(value?.state);
  if (rules.state !== 'NOT_USED') out.state = state;
  if (rules.state === 'REQUIRED' && !state) errors[`${key}.state`] = `Enter the ${rules.stateLabel.toLowerCase()}`;
  const district = norm(value?.district);
  if (rules.district !== 'NOT_USED' && district) out.district = district;
  if (rules.district === 'REQUIRED' && !district) errors[`${key}.district`] = `Enter the ${rules.districtLabel.toLowerCase()}`;
  const postalCode = norm(value?.postalCode).toUpperCase();
  if (rules.postalCode !== 'NOT_USED' && postalCode) {
    const wrong = checkPostalCode(rules, postalCode);
    if (wrong) errors[`${key}.postalCode`] = wrong;
    out.postalCode = postalCode;
  }
  if (rules.postalCode === 'REQUIRED' && !postalCode) errors[`${key}.postalCode`] = `Enter the ${rules.postalCodeLabel}`;
  return out;
}

/** Checks a contact person (name, phone and email all required); errors go to `<key>.name`, `<key>.phone`, `<key>.email`. */
export function checkContact(value: ContactPersonDto | undefined, key: string, errors: Record<string, string>): ContactPersonDto {
  const name = norm(value?.name);
  const phone = norm(value?.phone);
  if (!name) errors[`${key}.name`] = 'Name is required';
  if (!phone) errors[`${key}.phone`] = 'Phone is required';
  else if (!PHONE.test(phone)) errors[`${key}.phone`] = 'Enter a valid phone number';
  const email = checkEmail(value?.email, `${key}.email`, errors);
  return { name, phone, email };
}

/** True when nothing of an optional contact person or address was filled in. */
export function isBlank(value: object | undefined): boolean {
  return !value || Object.values(value).every((v) => !norm(v));
}
