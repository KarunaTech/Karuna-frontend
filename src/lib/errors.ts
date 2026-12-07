import { ApiError } from '@/api';
import { t } from '@/i18n';

/** User-facing text for any thrown value; ApiError codes map to `errors.<CODE>`. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return t(`errors.${e.code}`);
  return t('errors.INTERNAL');
}
