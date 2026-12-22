/* Doctors of a hospital (or of one department of it); a row opens the doctor's details page. */
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ApprovalBadge, DoctorPhoto } from '@/components/admin/DoctorBits';
import type { DepartmentDto, HospitalDoctorDto } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';
import { scheduleText } from '@/lib/patient';

export default function DoctorsTable({ hospitalId, doctors, departments, departmentId }: {
  hospitalId: string;
  doctors: HospitalDoctorDto[];
  departments: DepartmentDto[];
  /** Only this department's fee and schedule. */
  departmentId?: string;
}) {
  const router = useRouter();
  const deptName = (id: string) => departments.find((d) => d.id === id)?.name ?? id;
  return (
    <div className="table-wrap">
      <table className="table" data-table="doctors">
        <thead><tr><th>{t('platform.f.name')}</th><th>{t('doctors.license')}</th><th>{t('doctors.qualifications')}</th><th>{t(departmentId ? 'doctor.schedule' : 'phospital.deptSchedule')}</th><th>{t('consents.status')}</th></tr></thead>
        <tbody>
          {doctors.map(({ profile, approval, assignments }) => {
            const href = `/platform/doctors/${profile.id}?hospital=${hospitalId}`;
            const shown = assignments.filter((a) => !departmentId || a.departmentId === departmentId);
            return (
              <tr key={profile.id} data-doctor={profile.id} className="row-link" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) router.push(href); }}>
                <td>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <DoctorPhoto profile={profile} size={36} />
                    <div><Link href={href}><b>{profile.name}</b></Link><br /><small className="muted">{profile.specialty ?? '—'}</small></div>
                  </div>
                </td>
                <td>{profile.licenseNumber}</td>
                <td>{profile.qualifications}</td>
                <td>
                  {shown.map((a) => (
                    <div key={a.id} className={a.active ? '' : 'muted'}>
                      {!departmentId && <><b>{deptName(a.departmentId)}</b> · </>}{formatNpr(a.feePaisa)} · {t(`schedule.mode.${a.mode}`)}{!a.active && ` · ${t('common.inactive')}`}
                      <br /><small className="muted">{scheduleText(a.schedule) || '—'}</small>
                    </div>
                  ))}
                  {shown.length === 0 && '—'}
                </td>
                <td><ApprovalBadge status={approval.status} /></td>
              </tr>
            );
          })}
          {doctors.length === 0 && <tr><td colSpan={5} className="muted">{t('phospital.noDoctors')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
