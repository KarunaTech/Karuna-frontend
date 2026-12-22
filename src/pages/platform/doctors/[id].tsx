/* Platform admin: one doctor's complete profile (identity, approval and work at every hospital), with editing. */
import { useQueries, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import { ApprovalBadge, DoctorPhoto } from '@/components/admin/DoctorBits';
import ProfileDialog from '@/components/department/ProfileDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';
import { scheduleText } from '@/lib/patient';
import { formatDateBoth } from '@/lib/time';

export default function PlatformDoctor() {
  const router = useRouter();
  const modal = useModal();
  const id = typeof router.query.id === 'string' ? router.query.id : '';
  const doc = useQuery({ queryKey: ['platform', 'doctors', 'overview', id], queryFn: () => api.doctor.overview({ doctorProfileId: id }), enabled: !!id });
  const leaves = useQuery({ queryKey: ['platform', 'doctors', 'leaves', id], queryFn: () => api.doctor.listLeaves({ doctorProfileId: id }), enabled: !!id });
  // Set when opened from a hospital's page, to go back there.
  const from = typeof router.query.hospital === 'string' ? router.query.hospital : '';
  const hospitals = useQuery({ queryKey: ['platform', 'hospitals'], queryFn: () => api.hospital.list() });
  const hospitalIds = [...new Set((doc.data?.assignments ?? []).map((a) => a.hospitalId))];
  const depts = useQueries({
    queries: hospitalIds.map((h) => ({ queryKey: ['platform', 'departments', h], queryFn: () => api.hospital.listDepartments({ hospitalId: h }) })),
  });
  const hospitalName = (h: string) => hospitals.data?.find((x) => x.id === h)?.name ?? h;
  const deptName = (h: string, d: string) => depts[hospitalIds.indexOf(h)]?.data?.find((x) => x.id === d)?.name ?? d;
  const data = doc.data;
  const p = data?.profile;
  // Editing the identity sends every APPROVED hospital back to PENDING; warn when any hospital has approved the doctor.
  const anyApproved = data?.approvals.some((a) => a.status === 'APPROVED') ?? false;

  return (
    <AdminPage position="PLATFORM_ADMIN" title={p?.name ?? t('platform.nav.doctors')}>
      <div className="toolbar">
        <Link className="btn btn-ghost btn-sm" href={from ? `/platform/hospitals/${encodeURIComponent(from)}?tab=doctors` : '/platform/doctors'}>← {from ? hospitalName(from) : t('platform.nav.doctors')}</Link>
        {p && <button className="btn btn-primary" id="edit-doctor" onClick={() => modal.open((close) => <ProfileDialog profile={p} status={anyApproved ? 'APPROVED' : 'DRAFT'} onClose={close} />)}>{t('pdoctors.edit')}</button>}
      </div>
      <ErrorText error={doc.error ?? leaves.error} />
      {p && data && (
        <>
          <div className="panel" id="doctor-profile">
            <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
              <DoctorPhoto profile={p} size={72} />
              <div>
                <h3 style={{ margin: 0 }}>{p.name}</h3>
                <span className="muted">{p.specialty ?? '—'}</span>
              </div>
            </div>
            <dl className="kv" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '6px 16px', marginTop: 14 }}>
              <dt>{t('doctors.license')}</dt><dd data-license>{p.licenseNumber}</dd>
              <dt>{t('doctors.qualifications')}</dt><dd>{p.qualifications}</dd>
              <dt>{t('doctor.specialty')}</dt><dd>{p.specialty ?? '—'}</dd>
              <dt>{t('pdoctors.tier')}</dt><dd>{t(`pdoctors.tier.${p.tier}`)}</dd>
            </dl>
          </div>

          <h3 className="list-title">{t('pdoctors.approvals')}</h3>
          <div className="panel">
            <div className="table-wrap">
              <table className="table" id="doctor-approvals">
                <thead><tr><th>{t('pdoctors.hospital')}</th><th>{t('consents.status')}</th><th>{t('doctors.note')}</th></tr></thead>
                <tbody>
                  {data.approvals.map((a) => (
                    <tr key={a.hospitalId} data-approval-row={a.hospitalId}><td>{hospitalName(a.hospitalId)}</td><td><ApprovalBadge status={a.status} /></td><td>{a.reviewNote ?? '—'}</td></tr>
                  ))}
                  {data.approvals.length === 0 && <tr><td colSpan={3} className="muted">{t('pdoctors.noHospitals')}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <h3 className="list-title">{t('pdoctors.assignments')}</h3>
          <div className="panel">
            <div className="table-wrap">
              <table className="table" id="doctor-assignments">
                <thead><tr><th>{t('pdoctors.hospital')}</th><th>{t('pdoctors.department')}</th><th>{t('pdoctors.fee')}</th><th>{t('doctor.schedule')}</th><th>{t('consents.status')}</th></tr></thead>
                <tbody>
                  {data.assignments.map((a) => (
                    <tr key={a.id}>
                      <td>{hospitalName(a.hospitalId)}</td>
                      <td>{deptName(a.hospitalId, a.departmentId)}</td>
                      <td>{formatNpr(a.feePaisa)} · {t(`schedule.mode.${a.mode}`)}</td>
                      <td className="small">{scheduleText(a.schedule) || '—'}</td>
                      <td><span className={`badge ${a.active ? 'b-green' : 'b-gray'}`}>{a.active ? t('common.active') : t('common.inactive')}</span></td>
                    </tr>
                  ))}
                  {data.assignments.length === 0 && <tr><td colSpan={5} className="muted">{t('pdoctors.noHospitals')}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <h3 className="list-title">{t('phospital.leave')}</h3>
          <div className="panel">
            <div className="table-wrap">
              <table className="table" id="doctor-leaves">
                <thead><tr><th>{t('slip.date')}</th><th>{t('pdoctors.hospital')}</th><th>{t('phospital.reason')}</th></tr></thead>
                <tbody>
                  {[...(leaves.data ?? [])].sort((a, b) => b.date.localeCompare(a.date)).map((l) => <tr key={l.id}><td>{formatDateBoth(l.date)}</td><td>{hospitalName(l.hospitalId)}</td><td>{l.reason || '—'}</td></tr>)}
                  {leaves.isSuccess && leaves.data.length === 0 && <tr><td colSpan={3} className="muted">{t('phospital.noLeave')}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </AdminPage>
  );
}
