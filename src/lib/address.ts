// Formatting of postal addresses.
import type { AddressDto } from '@/dto';

/** "Street, City, State, Country"; empty parts are skipped. `short` leaves out the state and country. */
export function formatAddress(a: AddressDto | undefined, short = false): string {
  if (!a) return '';
  const parts = short ? [a.street, a.city] : [a.street, a.city, a.state, a.country];
  return parts.map((p) => p?.trim()).filter(Boolean).join(', ');
}
