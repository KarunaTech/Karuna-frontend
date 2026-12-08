import { ApiError } from '@/api';

/** `aria-invalid` for a field the server rejected (VALIDATION with fieldErrors). */
export function bad(error: unknown, field: string): { 'aria-invalid'?: true } {
  return error instanceof ApiError && error.fieldErrors?.[field] ? { 'aria-invalid': true } : {};
}
