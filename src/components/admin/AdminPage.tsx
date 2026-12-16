/* Shell of the platform and client admin screens: position gate, sidebar, title. */
import type { ReactNode } from 'react';
import type { Position } from '@/dto';
import PortalLayout from '../PortalLayout';
import RequirePosition from '../RequirePosition';
import { hospitalNav, platformNav } from './nav';

export default function AdminPage({ position, title, children }: { position: 'PLATFORM_ADMIN' | 'CLIENT_ADMIN'; title: string; children: ReactNode }) {
  const positions: Position[] = [position];
  return (
    <RequirePosition positions={positions}>
      <PortalLayout title={title} nav={position === 'PLATFORM_ADMIN' ? platformNav() : hospitalNav()}>{children}</PortalLayout>
    </RequirePosition>
  );
}
