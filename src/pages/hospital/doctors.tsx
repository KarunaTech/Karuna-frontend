/* Client admin: the doctors of each department. Add or link doctors, edit profiles, set fee and schedule, and approve,
   suspend or reinstate them for this hospital. Department heads only see this. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import { ApprovalBadge, DoctorPhoto } from '@/components/admin/DoctorBits';
import NoteDialog from '@/components/admin/NoteDialog';
import DoctorDialog from '@/components/department/DoctorDialog';
import ProfileDialog from '@/components/department/ProfileDialog';
import ScheduleDialog from '@/components/department/ScheduleDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import type { DepartmentDoctorDto, DoctorReviewDecision } from '@/dto';
import { t } from '@/i18n';
import { useDepartments, useHospitalId } from '@/lib/hospital-data';
import { formatNpr } from '@/lib/money';
import { scheduleText } from '@/lib/patient';

export default function HospitalDoctors() {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const departments = useDepartments();
  const [deptId, setDeptId] = useState('');
  const department = departments.data?.find((d) => d.id === deptId) ?? departments.data?.[0];
  const doctors = useQuery({
    queryKey: ['hospital', hospitalId, 'department-doctors', department?.id],
    queryFn: () => api.doctor.listForDepartment({ departmentId: department!.id }),
    enabled: !!department,
  });
  const waiting = useQuery({
    queryKey: ['hospital', hospitalId, 'doctor-approvals', 'PENDING'],
    queryFn: () => api.doctor.hospitalDoctors({ hospitalId }, { status: 'PENDING' }),
    enabled: !!hospitalId,
  });

  const review = useMutation({
    mutationFn: (v: { id: string; name: string; decision: DoctorReviewDecision; note?: string; reinstate?: boolean }) =>
      api.doctor.review({ hospitalId, doctorProfileId: v.id }, { decision: v.decision, note: v.note || undefined }),
    onSuccess: (_a, v) => {
      toast(t(v.reinstate ? 'doctors.done.REINSTATE' : `doctors.done.${v.decision}`, { name: v.name }), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
    },
  });
  const ask = (id: string, name: string, decision: 'REJECT' | 'SUSPEND') => modal.open((close) => (
    <NoteDialog
      title={t(decision === 'REJECT' ? 'doctors.rejectTitle' : 'doctors.suspendTitle', { name })}
      message={t('doctors.noteHint')}
      label={t('doctors.note')}
      required
      danger
      submitLabel={t(decision === 'REJECT' ? 'doctors.reject' : 'doctors.suspend')}
      onSubmit={(note) => review.mutateAsync({ id, name, decision, note })}
      onClose={close}
    />
  ));

  const actions = ({ profile, approval }: DepartmentDoctorDto) => {
    const s = approval.status;
    const go = (decision: DoctorReviewDecision, reinstate = false) => review.mutate({ id: profile.id, name: profile.name, decision, reinstate });
    return (
      <>
        {(s === 'PENDING' || s === 'DRAFT' || s === 'REJECTED') && <button className="btn btn-primary btn-sm" data-approve disabled={review.isPending} onClick={() => go('APPROVE')}>{t('doctors.approve')}</button>}
        {(s === 'PENDING' || s === 'DRAFT') && <button className="btn btn-danger-ghost btn-sm" data-reject onClick={() => ask(profile.id, profile.name, 'REJECT')}>{t('doctors.reject')}</button>}
        {s === 'APPROVED' && <button className="btn btn-danger-ghost btn-sm" data-suspend onClick={() => ask(profile.id, profile.name, 'SUSPEND')}>{t('doctors.suspend')}</button>}
        {s === 'SUSPENDED' && <button className="btn btn-primary btn-sm" data-reinstate disabled={review.isPending} onClick={() => go('APPROVE', true)}>{t('doctors.reinstate')}</button>}
      </>
    );
  };

  const rows = doctors.data ?? [];
  const pending = waiting.data ?? [];
  return (
    <AdminPage position="CLIENT_ADMIN" title={t('doctors.title')}>
      <p className="muted">{t('doctors.intro')}</p>
      {pending.length > 0 && (
        <div className="alloc-preview warn" role="note" id="doctors-waiting" style={{ marginBottom: 14 }}>
          <span className="badge b-amber">{t('doctors.queue', { n: pending.length })}</span>
          <span>{pending.map((x) => x.profile.name).join(', ')}</span>
        </div>
      )}
      <div className="toolbar">
        <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <span>{t('pdoctors.department')}</span>
          <select className="input" id="doctor-dept" value={department?.id ?? ''} onChange={(e) => setDeptId(e.target.value)} style={{ width: 'auto' }}>
            {(departments.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        {department && <button className="btn btn-primary" id="new-doctor" onClick={() => modal.open((close) => <DoctorDialog department={department} onClose={close} />)}>{t('doctor.add')}</button>}
      </div>
      <ErrorText error={departments.error ?? doctors.error ?? waiting.error ?? review.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th /><th>{t('platform.f.name')}</th><th>{t('doctors.license')}</th><th>{t('consents.status')}</th><th>{t('doctor.schedule')}</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => {
                const { profile, approval, assignment } = r;
                return (
                  <tr key={assignment.id} data-doctor-row={profile.id} data-doctor={profile.id}>
                    <td><DoctorPhoto profile={profile} size={36} /></td>
                    <td><b>{profile.name}</b><br /><small className="muted">{profile.specialty ?? profile.qualifications}</small></td>
                    <td>{profile.licenseNumber}</td>
                    <td>
                      <ApprovalBadge status={approval.status} />
                      {' '}<span className={`badge ${assignment.active && approval.status === 'APPROVED' ? 'b-green' : assignment.active ? 'b-amber' : 'b-gray'}`}>{assignment.active ? t(approval.status === 'APPROVED' ? 'doctor.bookable' : 'doctor.awaitingApproval') : t('doctor.notBookable')}</span>
                      {approval.reviewNote && <><br /><small className="muted">{t('doctors.note')}: {approval.reviewNote}</small></>}
                    </td>
                    <td>{formatNpr(assignment.feePaisa)} · {t(`schedule.mode.${assignment.mode}`)}<br /><small className="muted">{scheduleText(assignment.schedule)}</small></td>
                    <td className="right">
                      <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                        <button className="btn btn-ghost btn-sm" data-edit onClick={() => modal.open((close) => <ProfileDialog profile={profile} status={approval.status} onClose={close} />)}>{t('staff.edit')}</button>
                        <button className="btn btn-outline btn-sm" data-schedule onClick={() => modal.open((close) => <ScheduleDialog entry={r} onClose={close} />)}>{t('doctor.scheduleBtn')}</button>
                        {actions(r)}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {doctors.isSuccess && rows.length === 0 && <tr><td colSpan={6} className="muted">{t('doctor.none')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
