/* Department head: the doctors of the department, their approval status, fee and schedule. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import DeptPage from '@/components/department/DeptPage';
import DoctorDialog from '@/components/department/DoctorDialog';
import ProfileDialog from '@/components/department/ProfileDialog';
import ScheduleDialog from '@/components/department/ScheduleDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import type { DepartmentDoctorDto, DepartmentDto, DoctorProfileStatus } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { formatNpr } from '@/lib/money';
import { scheduleText } from '@/lib/patient';

const STATUS_CLASS: Record<DoctorProfileStatus, string> = { DRAFT: 'b-gray', PENDING: 'b-amber', APPROVED: 'b-green', REJECTED: 'b-red', SUSPENDED: 'b-red' };

function Doctors({ department }: { department: DepartmentDto }) {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const doctors = useQuery({ queryKey: ['hospital', hospitalId, 'department-doctors', department.id], queryFn: () => api.doctor.listForDepartment({ departmentId: department.id }) });
  const submit = useMutation({
    mutationFn: (profileId: string) => api.doctor.submit({ doctorProfileId: profileId }),
    onSuccess: (p) => {
      toast(t('doctor.submitted', { name: p.name }), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
    },
  });
  const rows: DepartmentDoctorDto[] = doctors.data ?? [];

  return (
    <>
      <div className="toolbar">
        <button className="btn btn-primary" id="new-doctor" onClick={() => modal.open((close) => <DoctorDialog department={department} onClose={close} />)}>{t('doctor.add')}</button>
      </div>
      <ErrorText error={doctors.error ?? submit.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('platform.f.name')}</th><th>{t('doctors.license')}</th><th>{t('consents.status')}</th><th>{t('doctor.schedule')}</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => {
                const { profile, assignment } = r;
                return (
                  <tr key={assignment.id} data-doctor-row={profile.id}>
                    <td><b>{profile.name}</b><br /><small className="muted">{profile.specialty ?? profile.qualifications}</small></td>
                    <td>{profile.licenseNumber}</td>
                    <td>
                      <span className={`badge ${STATUS_CLASS[profile.status]}`} data-profile-status>{t(`dprofile.${profile.status}`)}</span>
                      {' '}<span className={`badge ${assignment.active && profile.status === 'APPROVED' ? 'b-green' : assignment.active ? 'b-amber' : 'b-gray'}`}>{assignment.active ? t(profile.status === 'APPROVED' ? 'doctor.bookable' : 'doctor.awaitingApproval') : t('doctor.notBookable')}</span>
                      {profile.reviewNote && <><br /><small className="muted">{t('doctor.reviewNote')}: {profile.reviewNote}</small></>}
                    </td>
                    <td>{formatNpr(assignment.feePaisa)} · {t(`schedule.mode.${assignment.mode}`)}<br /><small className="muted">{scheduleText(assignment.schedule)}</small></td>
                    <td className="right">
                      <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                        <button className="btn btn-ghost btn-sm" data-edit onClick={() => modal.open((close) => <ProfileDialog profile={profile} onClose={close} />)}>{t('staff.edit')}</button>
                        <button className="btn btn-outline btn-sm" data-schedule onClick={() => modal.open((close) => <ScheduleDialog entry={r} onClose={close} />)}>{t('doctor.scheduleBtn')}</button>
                        {(profile.status === 'DRAFT' || profile.status === 'REJECTED') && (
                          <button className="btn btn-primary btn-sm" data-submit disabled={submit.isPending} onClick={() => submit.mutate(profile.id)}>{t('doctor.submit')}</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {doctors.isSuccess && rows.length === 0 && <tr><td colSpan={5} className="muted">{t('doctor.none')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export default function DepartmentDoctors() {
  return <DeptPage title={t('department.nav.doctors')}>{(department) => <Doctors key={department.id} department={department} />}</DeptPage>;
}
