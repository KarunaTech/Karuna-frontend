/* Shell of the department head screens: position gate, sidebar and the switcher between the departments the user heads. */
import type { ReactNode } from 'react';
import type { DepartmentDto } from '@/dto';
import { t } from '@/i18n';
import { useDepartments, useHospitalId } from '@/lib/hospital-data';
import { useStoredChoice } from '@/lib/portal-choice';
import { useSession } from '@/lib/session';
import ErrorText from '../ErrorText';
import PortalLayout from '../PortalLayout';
import RequirePosition from '../RequirePosition';
import { departmentNav } from './nav';

/** The departments this user heads in the active hospital. */
export function useHeadDepartments(): { all: DepartmentDto[]; current: DepartmentDto | undefined; choose: (id: string) => void; error: unknown; ready: boolean } {
  const { membership } = useSession();
  const hospitalId = useHospitalId();
  const departments = useDepartments();
  const mine = (departments.data ?? []).filter((d) => membership?.headOfDepartmentIds.includes(d.id));
  const [id, choose] = useStoredChoice(`karun_dept_${hospitalId}`, mine.map((d) => d.id));
  return { all: mine, current: mine.find((d) => d.id === id), choose, error: departments.error, ready: departments.isSuccess };
}

export default function DeptPage({ title, children }: { title: string; children: (department: DepartmentDto, all: DepartmentDto[]) => ReactNode }) {
  const heads = useHeadDepartments();
  return (
    <RequirePosition positions={['DEPT_HEAD']}>
      <PortalLayout title={title} nav={departmentNav()}>
        <ErrorText error={heads.error} />
        {heads.all.length > 1 && (
          <div className="toolbar">
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <span>{t('department.switch')}</span>
              <select className="input" id="dept-switch" value={heads.current?.id ?? ''} onChange={(e) => heads.choose(e.target.value)} style={{ width: 'auto' }}>
                {heads.all.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
          </div>
        )}
        {heads.current ? children(heads.current, heads.all) : heads.ready && <div className="empty">{t('department.noneHeaded')}</div>}
      </PortalLayout>
    </RequirePosition>
  );
}
