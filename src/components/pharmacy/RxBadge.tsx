import { t } from '@/i18n';

/** Marks a prescription-only medicine. */
export default function RxBadge() {
  return <span className="badge b-red" title={t('medicines.rxRequired')}>{t('medicine.rxBadge')}</span>;
}
