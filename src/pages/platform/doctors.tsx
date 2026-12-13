/* Platform admin: doctor approval queue, and suspension of approved doctors. */
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import NoteDialog from '@/components/admin/NoteDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import { Avatar } from '@/components/ui';
import type { DoctorProfileDto, DoctorReviewDecision } from '@/dto';
import { t } from '@/i18n';

function Photo({ profile }: { profile: DoctorProfileDto }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (profile.photoUrl) return <img src={profile.photoUrl} alt={profile.name} width={50} height={50} style={{ borderRadius: '50%', objectFit: 'cover' }} />;
  return <Avatar name={profile.name} />;
}

export default function PlatformDoctors() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const queue = useQuery({ queryKey: ['platform', 'doctors', 'pending'], queryFn: () => api.doctor.pendingQueue() });
  const approved = useQuery({ queryKey: ['platform', 'doctors', 'APPROVED'], queryFn: () => api.doctor.listProfiles({ status: 'APPROVED', size: 100 }) });
  const suspended = useQuery({ queryKey: ['platform', 'doctors', 'SUSPENDED'], queryFn: () => api.doctor.listProfiles({ status: 'SUSPENDED', size: 100 }) });
  const hospitals = useQuery({ queryKey: ['platform', 'hospitals'], queryFn: () => api.hospital.list() });
  const hospitalIds = [...new Set((queue.data ?? []).flatMap((q) => q.assignments.map((a) => a.hospitalId)))];
  const depts = useQueries({
    queries: hospitalIds.map((id) => ({ queryKey: ['platform', 'departments', id], queryFn: () => api.hospital.listDepartments({ hospitalId: id }) })),
  });
  const hospitalName = (id: string) => hospitals.data?.find((h) => h.id === id)?.name ?? id;
  const deptName = (hospitalId: string, id: string) => depts[hospitalIds.indexOf(hospitalId)]?.data?.find((d) => d.id === id)?.name ?? id;

  const review = useMutation({
    mutationFn: (v: { id: string; decision: DoctorReviewDecision; note?: string; reinstate?: boolean }) =>
      api.doctor.review({ doctorProfileId: v.id }, { decision: v.decision, note: v.note || undefined }),
    onSuccess: (p, v) => {
      toast(t(v.reinstate ? 'doctors.done.REINSTATE' : `doctors.done.${v.decision}`, { name: p.name }), 'success');
      queryClient.invalidateQueries({ queryKey: ['platform', 'doctors'] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
    },
  });
  // Reject and Suspend run in a dialog that shows its own error; Approve and Reinstate show theirs on the page.
  const ask = (id: string, decision: 'REJECT' | 'SUSPEND', name: string) => modal.open((close) => (
    <NoteDialog
      title={t(decision === 'REJECT' ? 'doctors.rejectTitle' : 'doctors.suspendTitle', { name })}
      message={t('doctors.noteHint')}
      label={t('doctors.note')}
      required
      danger
      submitLabel={t(decision === 'REJECT' ? 'doctors.reject' : 'doctors.suspend')}
      onSubmit={(note) => review.mutateAsync({ id, decision, note })}
      onClose={close}
    />
  ));

  const items = queue.data ?? [];
  const live = approved.data?.items ?? [];
  const held = suspended.data?.items ?? [];
  return (
    <AdminPage role="PLATFORM_ADMIN" title={t('platform.nav.doctors')}>
      <h3 className="list-title">{t('doctors.queue', { n: items.length })}</h3>
      <ErrorText error={queue.error ?? approved.error ?? suspended.error ?? review.error} />
      {queue.isSuccess && items.length === 0 && <div className="empty">{t('doctors.queueEmpty')}</div>}
      {items.map(({ profile, assignments }) => (
        <div key={profile.id} className="panel" data-doctor={profile.id}>
          <div className="panel-head">
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <Photo profile={profile} />
              <div><h3 style={{ margin: 0 }}>{profile.name}</h3><span className="muted">{profile.specialty}</span></div>
            </div>
            <div className="btn-row">
              <button className="btn btn-primary btn-sm" data-approve disabled={review.isPending} onClick={() => review.mutate({ id: profile.id, decision: 'APPROVE' })}>{t('doctors.approve')}</button>
              <button className="btn btn-danger-ghost btn-sm" data-reject onClick={() => ask(profile.id, 'REJECT', profile.name)}>{t('doctors.reject')}</button>
            </div>
          </div>
          <p><b>{t('doctors.license')}:</b> {profile.licenseNumber}</p>
          <p><b>{t('doctors.qualifications')}:</b> {profile.qualifications}</p>
          <p><b>{t('doctors.placedAt')}:</b></p>
          <ul>
            {assignments.map((a) => <li key={a.id}>{hospitalName(a.hospitalId)} — {deptName(a.hospitalId, a.departmentId)}</li>)}
          </ul>
        </div>
      ))}

      <h3 className="list-title">{t('doctors.approvedTitle')}</h3>
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('platform.f.name')}</th><th>{t('doctors.license')}</th><th>{t('doctors.qualifications')}</th><th /></tr></thead>
            <tbody>
              {live.map((p) => (
                <tr key={p.id} data-approved={p.id}>
                  <td>{p.name}</td>
                  <td>{p.licenseNumber}</td>
                  <td>{p.qualifications}</td>

                  <td className="right"><button className="btn btn-danger-ghost btn-sm" data-suspend onClick={() => ask(p.id, 'SUSPEND', p.name)}>{t('doctors.suspend')}</button></td>
                </tr>
              ))}
              {approved.isSuccess && live.length === 0 && <tr><td colSpan={4} className="muted">{t('doctors.noneApproved')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <h3 className="list-title">{t('doctors.suspendedTitle')}</h3>
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('platform.f.name')}</th><th>{t('doctors.license')}</th><th>{t('doctors.qualifications')}</th><th>{t('doctors.note')}</th><th /></tr></thead>
            <tbody>
              {held.map((p) => (
                <tr key={p.id} data-suspended={p.id}>
                  <td>{p.name}</td>
                  <td>{p.licenseNumber}</td>
                  <td>{p.qualifications}</td>
                  <td>{p.reviewNote}</td>
                  <td className="right"><button className="btn btn-primary btn-sm" data-reinstate disabled={review.isPending} onClick={() => review.mutate({ id: p.id, decision: 'APPROVE', reinstate: true })}>{t('doctors.reinstate')}</button></td>
                </tr>
              ))}
              {suspended.isSuccess && held.length === 0 && <tr><td colSpan={5} className="muted">{t('doctors.noneSuspended')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
