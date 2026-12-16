/* Shell of the doctor screens: position gate and sidebar. */
import type { ReactNode } from 'react';
import { useSession } from '@/lib/session';
import PortalLayout from '../PortalLayout';
import RequirePosition from '../RequirePosition';
import { doctorNav } from './nav';

/** The doctor profile of this login (the same profile at every hospital the doctor works at). */
export function useDoctorProfileId(): string | undefined {
  const { session, membership } = useSession();
  return membership?.doctorProfileId ?? session?.memberships.find((m) => m.doctorProfileId)?.doctorProfileId;
}

export default function DoctorPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <RequirePosition positions={['DOCTOR']}>
      <PortalLayout title={title} nav={doctorNav()}>{children}</PortalLayout>
    </RequirePosition>
  );
}
