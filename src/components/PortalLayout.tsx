/* Staff/patient portal shell: sidebar with the signed-in user, hospital switcher and navigation. */
import { useQueries, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import type { ReactNode } from 'react';
import { api } from '@/api';
import { t } from '@/i18n';
import { useSession } from '@/lib/session';
import Icon, { type IconName } from './Icon';
import { useToast } from './Toast';
import { Avatar } from './ui';

export interface PortalNavItem {
  href: string;
  label: string;
  icon: IconName;
}

function HospitalName({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['hospital', id], queryFn: () => api.hospital.get({ hospitalId: id }) });
  return <>{q.data?.name ?? id}</>;
}

export default function PortalLayout({ title, nav, children }: { title: string; nav: PortalNavItem[]; children: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const { session, activePosition, hospitalId, logout, switchHospital } = useSession();
  const memberships = session?.memberships ?? [];
  const names = useQueries({
    queries: memberships.length > 1
      ? memberships.map((m) => ({ queryKey: ['hospital', m.hospitalId], queryFn: () => api.hospital.get({ hospitalId: m.hospitalId }) }))
      : [],
  });
  if (!session) return null;

  return (
    <div className="staff-layout">
      <aside className="sidebar">
        <div className="sb-user">
          <Avatar name={session.user.name} small />
          <div><b>{session.user.name}</b><small>{activePosition ? t(`position.${activePosition}`) : ''}</small></div>
        </div>
        {memberships.length > 1 ? (
          <label className="field sb-hosp"><span>{t('nav.managingHospital')}</span>
            <select className="input" id="hosp-switch" value={hospitalId ?? ''} onChange={(e) => switchHospital(e.target.value)}>
              {memberships.map((m, i) => <option key={m.hospitalId} value={m.hospitalId}>{names[i]?.data?.name ?? m.hospitalId}</option>)}
            </select>
          </label>
        ) : hospitalId ? (
          <div className="sb-hosp-name"><Icon name="building" /><HospitalName id={hospitalId} /></div>
        ) : null}
        <nav className="sb-nav">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className={router.pathname === n.href || (n.href.split('/').length > 2 && router.pathname.startsWith(`${n.href}/`)) ? 'active' : ''}><Icon name={n.icon} />{n.label}</Link>
          ))}
        </nav>
        <button className="btn btn-ghost btn-sm sb-logout" id="logout" onClick={() => {
          // RequirePosition sees the session go and owns the redirect to the sign-in page.
          logout();
          toast(t('login.signedOut'));
        }}>{t('nav.signOut')}</button>
      </aside>
      <div className="staff-main" id="staff-main">
        <div className="page-head"><h2>{title}</h2></div>
        {children}
      </div>
    </div>
  );
}
