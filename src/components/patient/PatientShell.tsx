import type { ReactNode } from 'react';
import { t } from '@/i18n';
import PortalLayout, { type PortalNavItem } from '../PortalLayout';
import RequirePosition from '../RequirePosition';

const NAV: PortalNavItem[] = [
  { href: '/patient', label: t('nav.myAppointments'), icon: 'calendar' },
  { href: '/patient/records', label: t('patient.records'), icon: 'clipboard' },
  { href: '/patient/consents', label: t('patient.consents'), icon: 'shield' },
  { href: '/book', label: t('nav.book'), icon: 'ticket' },
];

/** Signed-in patient pages: guard plus the account sidebar. */
export default function PatientShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <RequirePosition positions={['PATIENT']}>
      <PortalLayout title={title} nav={NAV}>{children}</PortalLayout>
    </RequirePosition>
  );
}
