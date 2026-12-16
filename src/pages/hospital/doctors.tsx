/* Client admin: approve doctors for this hospital, and suspend or reinstate them. Approval applies to this hospital only. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import NoteDialog from '@/components/admin/NoteDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import { Avatar } from '@/components/ui';
import type { DoctorProfileDto, DoctorReviewDecision, HospitalDoctorDto } from '@/dto';
import { t } from '@/i18n';
import { useDepartments, useHospitalId } from '@/lib/hospital-data';

function Photo({ profile }: { profile: DoctorProfileDto }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (profile.photoUrl) return <img src={profile.photoUrl} alt={profile.name} width={50} height={50} style={{ borderRadius: '50%', objectFit: 'cover' }} />;
  return <Avatar name={profile.name} />;
}

export default function HospitalDoctors() {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const departments = useDepartments();
  const doctors = useQuery({
    queryKey: ['hospital', hospitalId, 'doctor-approvals'],
    queryFn: () => api.doctor.hospitalDoctors({ hospitalId }),
    enabled: !!hospitalId,
  });
  const deptName = (id: string) => departments.data?.find((d) => d.id === id)?.name ?? id;
  const depts = (x: HospitalDoctorDto) => x.assignments.map((a) => deptName(a.departmentId)).join(', ');

  const review = useMutation({
    mutationFn: (v: { id: string; decision: DoctorReviewDecision; note?: string; reinstate?: boolean }) =>
      api.doctor.review({ hospitalId, doctorProfileId: v.id }, { decision: v.decision, note: v.note || undefined }),
    onSuccess: (_a, v) => {
      const name = doctors.data?.find((x) => x.profile.id === v.id)?.profile.name ?? '';
      toast(t(v.reinstate ? 'doctors.done.REINSTATE' : `doctors.done.${v.decision}`, { name }), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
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

  const all = doctors.data ?? [];
  const items = all.filter((x) => x.approval.status === 'PENDING');
  const live = all.filter((x) => x.approval.status === 'APPROVED');
  const held = all.filter((x) => x.approval.status === 'SUSPENDED');
  return (
    <AdminPage position="CLIENT_ADMIN" title={t('doctors.title')}>
      <p className="muted">{t('doctors.intro')}</p>
      <h3 className="list-title">{t('doctors.queue', { n: items.length })}</h3>
      <ErrorText error={doctors.error ?? review.error} />
      {doctors.isSuccess && items.length === 0 && <div className="empty">{t('doctors.queueEmpty')}</div>}
      {items.map((x) => (
        <div key={x.profile.id} className="panel" data-doctor={x.profile.id}>
          <div className="panel-head">
            <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
              <Photo profile={x.profile} />
              <div><h3 style={{ margin: 0 }}>{x.profile.name}</h3><span className="muted">{x.profile.specialty}</span></div>
            </div>
            <div className="btn-row">
              <button className="btn btn-primary btn-sm" data-approve disabled={review.isPending} onClick={() => review.mutate({ id: x.profile.id, decision: 'APPROVE' })}>{t('doctors.approve')}</button>
              <button className="btn btn-danger-ghost btn-sm" data-reject onClick={() => ask(x.profile.id, 'REJECT', x.profile.name)}>{t('doctors.reject')}</button>
            </div>
          </div>
          <p><b>{t('doctors.license')}:</b> {x.profile.licenseNumber}</p>
          <p><b>{t('doctors.qualifications')}:</b> {x.profile.qualifications}</p>
          <p><b>{t('doctors.placedAt')}:</b> {depts(x)}</p>
        </div>
      ))}

      <h3 className="list-title">{t('doctors.approvedTitle')}</h3>
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('platform.f.name')}</th><th>{t('doctors.license')}</th><th>{t('doctors.placedAt')}</th><th /></tr></thead>
            <tbody>
              {live.map((x) => (
                <tr key={x.profile.id} data-approved={x.profile.id}>
                  <td>{x.profile.name}</td>
                  <td>{x.profile.licenseNumber}</td>
                  <td>{depts(x)}</td>
                  <td className="right"><button className="btn btn-danger-ghost btn-sm" data-suspend onClick={() => ask(x.profile.id, 'SUSPEND', x.profile.name)}>{t('doctors.suspend')}</button></td>
                </tr>
              ))}
              {doctors.isSuccess && live.length === 0 && <tr><td colSpan={4} className="muted">{t('doctors.noneApproved')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <h3 className="list-title">{t('doctors.suspendedTitle')}</h3>
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('platform.f.name')}</th><th>{t('doctors.license')}</th><th>{t('doctors.placedAt')}</th><th>{t('doctors.note')}</th><th /></tr></thead>
            <tbody>
              {held.map((x) => (
                <tr key={x.profile.id} data-suspended={x.profile.id}>
                  <td>{x.profile.name}</td>
                  <td>{x.profile.licenseNumber}</td>
                  <td>{depts(x)}</td>
                  <td>{x.approval.reviewNote}</td>
                  <td className="right"><button className="btn btn-primary btn-sm" data-reinstate disabled={review.isPending} onClick={() => review.mutate({ id: x.profile.id, decision: 'APPROVE', reinstate: true })}>{t('doctors.reinstate')}</button></td>
                </tr>
              ))}
              {doctors.isSuccess && held.length === 0 && <tr><td colSpan={5} className="muted">{t('doctors.noneSuspended')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
