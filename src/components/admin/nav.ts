import { t } from '@/i18n';
import type { PortalNavItem } from '../PortalLayout';

export const platformNav = (): PortalNavItem[] => [
  { href: '/platform', label: t('platform.nav.hospitals'), icon: 'building' },
  { href: '/platform/doctors', label: t('platform.nav.doctors'), icon: 'stethoscope' },
  { href: '/platform/partners', label: t('platform.nav.partners'), icon: 'inbox' },
  { href: '/platform/countries', label: t('platform.nav.countries'), icon: 'globe' },
  { href: '/platform/plans', label: t('platform.nav.plans'), icon: 'card' },
  { href: '/platform/devices', label: t('platform.nav.devices'), icon: 'shield' },
  { href: '/platform/audit', label: t('platform.nav.audit'), icon: 'clipboard' },
  { href: '/platform/notifications', label: t('platform.nav.notifications'), icon: 'phone' },
];

export const hospitalNav = (): PortalNavItem[] => [
  { href: '/hospital', label: t('hospital.nav.departments'), icon: 'building' },
  { href: '/hospital/desks', label: t('hospital.nav.desks'), icon: 'ticket' },
  { href: '/hospital/staff', label: t('hospital.nav.staff'), icon: 'userPlus' },
  { href: '/hospital/doctors', label: t('hospital.nav.doctors'), icon: 'stethoscope' },
  { href: '/hospital/settings', label: t('hospital.nav.settings'), icon: 'settings' },
  { href: '/hospital/reports', label: t('hospital.nav.reports'), icon: 'pulse' },
  { href: '/hospital/devices', label: t('hospital.nav.devices'), icon: 'shield' },
];
