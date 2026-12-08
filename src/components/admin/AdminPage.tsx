/* Shell of the platform and hospital admin screens: role gate, sidebar, title. */
import type { ReactNode } from 'react';
import type { Role } from '@/dto';
import PortalLayout from '../PortalLayout';
import RequireRole from '../RequireRole';
import { hospitalNav, platformNav } from './nav';

export default function AdminPage({ role, title, children }: { role: 'PLATFORM_ADMIN' | 'HOSPITAL_ADMIN'; title: string; children: ReactNode }) {
  const roles: Role[] = [role];
  return (
    <RequireRole roles={roles}>
      <PortalLayout title={title} nav={role === 'PLATFORM_ADMIN' ? platformNav() : hospitalNav()}>{children}</PortalLayout>
    </RequireRole>
  );
}
