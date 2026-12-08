import { t } from '@/i18n';
import type { PortalNavItem } from '../PortalLayout';

export const doctorNav = (): PortalNavItem[] => [
  { href: '/doctor', label: t('doctor.nav.schedule'), icon: 'stethoscope' },
];
