import { t } from '@/i18n';
import type { PortalNavItem } from '../PortalLayout';

export const receptionNav = (): PortalNavItem[] => [
  { href: '/reception', label: t('reception.nav.today'), icon: 'calendar' },
  { href: '/reception/book', label: t('reception.nav.book'), icon: 'userPlus' },
  { href: '/reception/queue', label: t('reception.nav.queue'), icon: 'clock' },
  { href: '/reception/billing', label: t('reception.nav.billing'), icon: 'clipboard' },
];
