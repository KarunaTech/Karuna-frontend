/* Platform admin: every doctor on the platform, with their approval at each hospital. A row opens the full profile. */
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import { ApprovalBadge, DoctorPhoto } from '@/components/admin/DoctorBits';
import Pager from '@/components/admin/Pager';
import ErrorText from '@/components/ErrorText';
import { t } from '@/i18n';

const SIZE = 20;

export default function PlatformDoctors() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const query = { q: q.trim() || undefined, page, size: SIZE };
  const list = useQuery({ queryKey: ['platform', 'doctors', query], queryFn: () => api.doctor.listProfiles(query) });
  const hospitals = useQuery({ queryKey: ['platform', 'hospitals'], queryFn: () => api.hospital.list() });
  const hospitalName = (id: string) => hospitals.data?.find((h) => h.id === id)?.name ?? id;
  const rows = list.data?.items ?? [];

  return (
    <AdminPage position="PLATFORM_ADMIN" title={t('platform.nav.doctors')}>
      <div className="toolbar">
        <input className="input" id="doctor-search" aria-label={t('pdoctors.search')} placeholder={t('pdoctors.search')} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table" id="doctors-table">
            <thead><tr><th /><th>{t('platform.f.name')}</th><th>{t('doctors.license')}</th><th>{t('doctor.specialty')}</th><th>{t('pdoctors.hospitals')}</th></tr></thead>
            <tbody>
              {rows.map(({ profile, approvals }) => (
                <tr key={profile.id} data-doctor-row={profile.id} className="row-click" style={{ cursor: 'pointer' }} onClick={() => router.push(`/platform/doctors/${profile.id}`)}>
                  <td><DoctorPhoto profile={profile} size={36} /></td>
                  <td><Link href={`/platform/doctors/${profile.id}`} onClick={(e) => e.stopPropagation()}><b>{profile.name}</b></Link><br /><small className="muted">{profile.qualifications}</small></td>
                  <td>{profile.licenseNumber}</td>
                  <td>{profile.specialty ?? '—'}</td>
                  <td>
                    {approvals.map((a) => <div key={a.hospitalId} className="small">{hospitalName(a.hospitalId)} <ApprovalBadge status={a.status} /></div>)}
                    {approvals.length === 0 && <span className="muted">—</span>}
                  </td>
                </tr>
              ))}
              {list.isSuccess && rows.length === 0 && <tr><td colSpan={5} className="muted">{t('pdoctors.none')}</td></tr>}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={SIZE} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
    </AdminPage>
  );
}
