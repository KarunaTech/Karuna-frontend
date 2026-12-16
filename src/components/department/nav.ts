import { t } from '@/i18n';
import type { PortalNavItem } from '../PortalLayout';

export const departmentNav = (): PortalNavItem[] => [
  { href: '/department', label: t('department.nav.overview'), icon: 'pulse' },
  { href: '/department/appointments', label: t('department.nav.appointments'), icon: 'calendar' },
  { href: '/department/doctors', label: t('department.nav.doctors'), icon: 'stethoscope' },
  { href: '/department/desks', label: t('department.nav.desks'), icon: 'ticket' },
];
