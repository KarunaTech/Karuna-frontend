/* Department head: the reception desks that serve the department and who works there. Read only: the client admin sets the links. */
import DeptPage from '@/components/department/DeptPage';
import ErrorText from '@/components/ErrorText';
import type { DepartmentDto } from '@/dto';
import { t } from '@/i18n';
import { useDepartments, useDesks, useStaff } from '@/lib/hospital-data';

function Desks({ department }: { department: DepartmentDto }) {
  const desks = useDesks();
  const departments = useDepartments();
  const staff = useStaff();
  const nameOf = (id: string) => departments.data?.find((d) => d.id === id)?.name ?? id;
  const mine = (desks.data ?? []).filter((d) => d.departmentIds.includes(department.id));
  return (
    <>
      <p className="muted">{t('deskLinks.intro')}</p>
      <ErrorText error={desks.error ?? staff.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('desks.name')}</th><th>{t('desks.receptionists')}</th><th>{t('deskLinks.otherDepts')}</th></tr></thead>
            <tbody>
              {mine.map((d) => (
                <tr key={d.id} data-desk={d.id}>
                  <td><b>{d.name}</b></td>
                  <td>{(staff.data ?? []).filter((s) => s.active && s.deskIds.includes(d.id)).map((s) => s.name).join(', ') || '—'}</td>
                  <td>{d.departmentIds.filter((x) => x !== department.id).map((x) => <span key={x} className="chip" style={{ marginRight: 6 }}>{nameOf(x)}</span>)}</td>
                </tr>
              ))}
              {desks.isSuccess && mine.length === 0 && <tr><td colSpan={3} className="muted">{t('deskLinks.none')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export default function DepartmentDesks() {
  return <DeptPage title={t('department.nav.desks')}>{(department) => <Desks key={department.id} department={department} />}</DeptPage>;
}
