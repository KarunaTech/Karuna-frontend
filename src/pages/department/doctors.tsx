/* Department head: the doctors of the department, their approval, fee and schedule. Read only: the client admin manages them. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { ApprovalBadge, DoctorPhoto } from '@/components/admin/DoctorBits';
import DeptPage from '@/components/department/DeptPage';
import ErrorText from '@/components/ErrorText';
import type { DepartmentDto } from '@/dto';
import { t } from '@/i18n';
import { useHospitalId } from '@/lib/hospital-data';
import { formatNpr } from '@/lib/money';
import { scheduleText } from '@/lib/patient';

function Doctors({ department }: { department: DepartmentDto }) {
  const hospitalId = useHospitalId();
  const doctors = useQuery({ queryKey: ['hospital', hospitalId, 'department-doctors', department.id], queryFn: () => api.doctor.listForDepartment({ departmentId: department.id }) });
  const rows = doctors.data ?? [];
  return (
    <>
      <p className="muted">{t('department.readOnly')}</p>
      <ErrorText error={doctors.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th /><th>{t('platform.f.name')}</th><th>{t('doctors.license')}</th><th>{t('consents.status')}</th><th>{t('doctor.schedule')}</th></tr></thead>
            <tbody>
              {rows.map(({ profile, approval, assignment }) => (
                <tr key={assignment.id} data-doctor-row={profile.id}>
                  <td><DoctorPhoto profile={profile} size={36} /></td>
                  <td><b>{profile.name}</b><br /><small className="muted">{profile.specialty ?? profile.qualifications}</small></td>
                  <td>{profile.licenseNumber}</td>
                  <td>
                    <ApprovalBadge status={approval.status} />
                    {' '}<span className={`badge ${assignment.active && approval.status === 'APPROVED' ? 'b-green' : 'b-gray'}`}>{assignment.active && approval.status === 'APPROVED' ? t('doctor.bookable') : t('doctor.notBookable')}</span>
                  </td>
                  <td>{formatNpr(assignment.feePaisa)} · {t(`schedule.mode.${assignment.mode}`)}<br /><small className="muted">{scheduleText(assignment.schedule)}</small></td>
                </tr>
              ))}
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
