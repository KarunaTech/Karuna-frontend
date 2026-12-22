// Primary contact helpers shared by the forms and the mock API.
import type { OrganizationContactDto, OrganizationContactRequest } from '@/dto';

/** `+` and 1 to 4 digits, no leading zero: `+977`, `+1`. */
export const DIAL_CODE = /^\+[1-9]\d{0,3}$/;

/** Suggested designations (the field takes any text). */
export const DESIGNATIONS = ['Owner', 'Hospital director', 'Medical director', 'Practice manager', 'IT administrator', 'Administrator', 'Finance manager'];

/** Digits of a phone number typed with spaces, dashes, dots or brackets. */
export const phoneDigits = (s: string | undefined) => (s ?? '').replace(/[\s().-]/g, '');

/** "First Middle Last". */
export function contactName(c: Pick<OrganizationContactRequest, 'firstName' | 'middleName' | 'lastName'>): string {
  return [c.firstName, c.middleName, c.lastName].map((p) => p?.trim()).filter(Boolean).join(' ');
}

/** "+977 9851012345". */
export function fullMobile(c: Pick<OrganizationContactDto, 'dialCode' | 'mobile'>): string {
  return `${c.dialCode} ${c.mobile}`.trim();
}

/** "Tika Ram Gautam" → first Tika, middle Ram, last Gautam; one word → first name only. */
export function splitName(full: string): { firstName: string; middleName?: string; lastName: string } {
  const words = full.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return { firstName: words[0] ?? '', lastName: '' };
  const middle = words.slice(1, -1).join(' ');
  return { firstName: words[0], ...(middle ? { middleName: middle } : {}), lastName: words[words.length - 1] };
}

/** A phone as typed (maybe with a `+code` in front) split into dialing code and digits, given the country's code. */
export function splitPhone(phone: string, countryDialCode: string): { dialCode: string; mobile: string } {
  const digits = phoneDigits(phone);
  if (countryDialCode && digits.startsWith(countryDialCode)) return { dialCode: countryDialCode, mobile: digits.slice(countryDialCode.length) };
  const m = /^(\+[1-9]\d{0,3})(\d{6,})$/.exec(digits);
  if (digits.startsWith('+') && m && !countryDialCode) return { dialCode: m[1], mobile: m[2] };
  return { dialCode: countryDialCode, mobile: digits.replace(/^\+/, '') };
}
