/* Hospital staff portal shell: sidebar with the signed-in user, hospital switcher and tabs. */
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect } from 'react';
import * as Store from '@/lib/store';
import { useStore } from '@/lib/hooks';
import { currentHospitalId, currentUser, setHospital, signOut } from '@/lib/session';
import { staffView } from '@/lib/state';
import type { Staff } from '@/lib/types';
import Icon, { type IconName } from '../Icon';
import { useToast } from '../Toast';
import { Avatar } from '../ui';
import AdminTab from './AdminTab';
import AppointmentsTab from './AppointmentsTab';
import DoctorsTab from './DoctorsTab';
import StaffLogin from './Login';
import QueueTab from './QueueTab';
import WalkinTab from './WalkinTab';

export interface StaffCtx {
  me: Staff;
  hid: string;
}

const TABS: { key: string; icon: IconName; label: string; role?: 'admin'; View: (p: StaffCtx) => React.ReactNode }[] = [
  { key: 'appointments', icon: 'clipboard', label: 'Appointments', View: AppointmentsTab },
  { key: 'walkin', icon: 'userPlus', label: 'Register patient', View: WalkinTab },
  { key: 'queue', icon: 'clock', label: 'Live queue', View: QueueTab },
  { key: 'doctors', icon: 'stethoscope', label: 'Doctors & schedules', View: DoctorsTab },
  { key: 'admin', icon: 'settings', label: 'Administration', role: 'admin', View: AdminTab },
];

export default function StaffPortal({ tab }: { tab: string }) {
  useStore();
  const router = useRouter();
  const toast = useToast();
  const me = currentUser();
  const tabs = me ? TABS.filter((t) => !t.role || t.role === me.role) : [];
  const current = tabs.find((t) => t.key === tab);

  useEffect(() => {
    if (me && !current) router.replace('/staff/appointments');
  }, [me, current, router]);

  if (!me) return <StaffLogin />;
  if (!current) return null;

  const hid = currentHospitalId(me);
  const hosp = Store.hospital(hid);
  const allHosp = Store.hospitals({ includeInactive: true });
  const View = current.View;

  return (
    <div className="staff-layout">
      <aside className="sidebar">
        <div className="sb-user"><Avatar name={me.name} small /><div><b>{me.name}</b><small>{me.role === 'admin' ? 'Administrator' : 'Front desk'}</small></div></div>
        {me.role === 'admin' ? (
          <label className="field sb-hosp"><span>Managing hospital</span>
            <select className="input" id="hosp-switch" value={hid} onChange={(e) => {
              staffView.set({ doctorId: '' });
              setHospital(e.target.value);
            }}>
              {allHosp.map((h) => <option key={h.id} value={h.id}>{h.name}{h.active === false ? ' (inactive)' : ''}</option>)}
            </select>
          </label>
        ) : (
          <div className="sb-hosp-name"><Icon name="building" />{hosp?.name}</div>
        )}
        <nav className="sb-nav">
          {tabs.map((t) => (
            <Link key={t.key} href={`/staff/${t.key}`} className={t.key === tab ? 'active' : ''}><Icon name={t.icon} />{t.label}</Link>
          ))}
        </nav>
        <button className="btn btn-ghost btn-sm sb-logout" id="logout" onClick={() => {
          signOut();
          toast('Signed out.');
          router.push('/staff');
        }}>Sign out</button>
      </aside>
      <div className="staff-main" id="staff-main">
        {!hosp && tab !== 'admin'
          ? <div className="empty">No hospital set up yet. Add one under Administration.</div>
          : <View key={hid} me={me} hid={hid} />}
      </div>
    </div>
  );
}
