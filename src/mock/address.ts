// Validation of addresses, contact persons and emails, shared by the hospital, staff and patient handlers.
import type { AddressDto, ContactPersonDto } from '../dto';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+\-\s]{7,15}$/;
const PARTS = ['country', 'state', 'city', 'street'] as const;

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

/** Checks that every part of the address is filled in; errors go to `<key>.country`, `<key>.state`, ... */
export function checkAddress(value: AddressDto | undefined, key: string, errors: Record<string, string>): AddressDto {
  const out = { country: '', state: '', city: '', street: '' };
  for (const part of PARTS) {
    out[part] = norm(value?.[part]);
    if (!out[part]) errors[`${key}.${part}`] = 'This field is required';
  }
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
