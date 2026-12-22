// Postal addresses as one line: line 1, line 2, city, district, state and postal code, country.
import type { AddressDto } from '@/dto';

/** "Line 1, Line 2, City, District, State Postal code, Country"; empty parts are skipped. `short` keeps only the street and city. */
export function formatAddress(a: AddressDto | undefined, short = false): string {
  if (!a) return '';
  if (short) return [a.street, a.city].map((p) => p?.trim()).filter(Boolean).join(', ');
  const statePostal = [a.state, a.postalCode].map((p) => p?.trim()).filter(Boolean).join(' ');
  const district = a.district?.trim() && a.district.trim().toLowerCase() !== a.city.trim().toLowerCase() ? a.district : undefined;
  return [a.street, a.line2, a.city, district, statePostal, a.country].map((p) => p?.trim()).filter(Boolean).join(', ');
}
