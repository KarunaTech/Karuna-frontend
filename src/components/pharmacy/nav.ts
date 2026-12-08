import { t } from '@/i18n';
import type { PortalNavItem } from '../PortalLayout';

export const pharmacyNav = (): PortalNavItem[] => [
  { href: '/pharmacy', label: t('pharmacy.nav.queue'), icon: 'clipboard' },
  { href: '/pharmacy/counter', label: t('pharmacy.nav.counter'), icon: 'ticket' },
  { href: '/pharmacy/medicines', label: t('pharmacy.nav.medicines'), icon: 'pulse' },
  { href: '/pharmacy/stock', label: t('pharmacy.nav.stock'), icon: 'building' },
];
