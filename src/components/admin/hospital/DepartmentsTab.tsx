/* Departments; a row opens one (?dept=) with its head, doctors, staff and reception desks. */
import Link from 'next/link';
import { useRouter } from 'next/router';
import ErrorText from '@/components/ErrorText';
import { t } from '@/i18n';
import DoctorsTable from './DoctorsTable';
import StaffTable from './StaffTable';
import { useStructure } from './structure';

export default function DepartmentsTab({ hospitalId }: { hospitalId: string }) {
  const router = useRouter();
  const data = useStructure(hospitalId);
  const list = `/platform/hospitals/${hospitalId}?tab=departments`;
  if (!data.ready) return <ErrorText error={data.error} />;
  const dept = data.departments.find((d) => d.id === router.query.dept);

  if (dept) {
    const desks = data.desksOf(dept.id);
    return (
      <div data-department={dept.id}>
        <div className="toolbar"><Link className="btn btn-ghost btn-sm" href={list} shallow scroll={false}>← {t('phospital.allDepartments')}</Link></div>
        <div className="panel">
          <h3 style={{ margin: 0 }}>{dept.name}</h3>
          <span className="muted">{t('dept.head')}: {data.staffName(dept.headUserId) ?? '—'}</span>
        </div>
        <h3 className="list-title">{t('hospital.nav.doctors')}</h3>
        <div className="panel"><DoctorsTable hospitalId={hospitalId} doctors={data.doctorsIn(dept.id)} departments={data.departments} departmentId={dept.id} /></div>
        <h3 className="list-title">{t('hospital.nav.staff')}</h3>
        <div className="panel"><StaffTable people={data.staffIn(dept)} data={data} headUserId={dept.headUserId} /></div>
        <h3 className="list-title">{t('hospital.nav.desks')}</h3>
        <div className="panel">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{t('desks.name')}</th><th>{t('desks.receptionists')}</th></tr></thead>
              <tbody>
                {desks.map((d) => <tr key={d.id}><td><b>{d.name}</b></td><td>{data.staff.filter((s) => s.deskIds.includes(d.id)).map((s) => s.name).join(', ') || '—'}</td></tr>)}
                {desks.length === 0 && <tr><td colSpan={2} className="muted">{t('desks.none')}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="table-wrap">
        <table className="table" data-table="departments">
          <thead><tr><th>{t('dept.name')}</th><th>{t('dept.head')}</th><th className="right">{t('hospital.nav.doctors')}</th><th className="right">{t('hospital.nav.staff')}</th><th>{t('hospital.nav.desks')}</th></tr></thead>
          <tbody>
            {data.departments.map((d) => {
              const href = `${list}&dept=${d.id}`;
              return (
                <tr key={d.id} data-dept={d.id} className="row-link" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) router.push(href, undefined, { shallow: true, scroll: false }); }}>
                  <td><Link href={href} shallow scroll={false}><b>{d.name}</b></Link></td>
                  <td>{data.staffName(d.headUserId) ?? '—'}</td>
                  <td className="right">{data.doctorsIn(d.id).length}</td>
                  <td className="right">{data.staffIn(d).length}</td>
                  <td>{data.desksOf(d.id).map((x) => x.name).join(', ') || '—'}</td>
                </tr>
              );
            })}
            {data.departments.length === 0 && <tr><td colSpan={5} className="muted">{t('dept.none')}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
