import { ApiError } from '@/api';
import { t } from '@/i18n';

/** User-facing text for any thrown value; ApiError codes map to `errors.<CODE>`. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return t(`errors.${e.code}`);
  return t('errors.INTERNAL');
}

/** The server's per-field messages of a VALIDATION error, each once. */
export function detailMessages(e: unknown): string[] {
  if (!(e instanceof ApiError) || !e.fieldErrors) return [];
  return [...new Set(Object.values(e.fieldErrors).filter((m) => typeof m === 'string' && m.trim() !== ''))];
}

/** The generic line followed by the server's field messages, as one string (for dialogs that keep the error as text). */
export function fullErrorMessage(e: unknown): string {
  return [errorMessage(e), ...detailMessages(e)].join(' ');
}
