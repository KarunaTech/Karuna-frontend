/* Platform admin: audit log of every hospital, including refused logins that belong to none. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import AuditTable from '@/components/admin/AuditTable';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import { t } from '@/i18n';

const SIZE = 20;

export default function PlatformAudit() {
  const [hospitalId, setHospitalId] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(0);
  const hospitals = useQuery({ queryKey: ['platform', 'hospitals'], queryFn: () => api.hospital.list() });
  const q = { hospitalId: hospitalId || undefined, action: action.trim() || undefined, page, size: SIZE };
  const log = useQuery({ queryKey: ['platform', 'audit', q], queryFn: () => api.admin.platformAuditLog(q) });
  const name = (id: string) => hospitals.data?.find((h) => h.id === id)?.name ?? id;

  return (
    <AdminPage position="PLATFORM_ADMIN" title={t('platform.nav.audit')}>
      <div className="toolbar">
        <select className="input" aria-label={t('devices.hospital')} value={hospitalId} onChange={(e) => { setHospitalId(e.target.value); setPage(0); }}>
          <option value="">{t('audit.allHospitals')}</option>
          {(hospitals.data ?? []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <input className="input" aria-label={t('audit.action')} placeholder={t('audit.action')} value={action} onChange={(e) => { setAction(e.target.value.toUpperCase()); setPage(0); }} />
      </div>
      <ErrorText error={log.error} />
      <div className="panel">
        <AuditTable rows={log.data?.items ?? []} hospitalName={name} />
        <Pager page={page} size={SIZE} total={log.data?.total ?? 0} onPage={setPage} />
      </div>
    </AdminPage>
  );
}
