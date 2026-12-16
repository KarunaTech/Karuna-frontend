/* Shell of the reception screens: position gate, sidebar and the desk the receptionist works at. */
import type { ReactNode } from 'react';
import type { DepartmentDto, ReceptionDeskDto } from '@/dto';
import { t } from '@/i18n';
import { useMyDesk } from '@/lib/desk';
import ErrorText from '../ErrorText';
import PortalLayout from '../PortalLayout';
import RequirePosition from '../RequirePosition';
import { receptionNav } from './nav';

export default function ReceptionPage({ title, children }: { title: string; children: (desk: ReceptionDeskDto, departments: DepartmentDto[]) => ReactNode }) {
  const mine = useMyDesk();
  return (
    <RequirePosition positions={['RECEPTIONIST']}>
      <PortalLayout title={title} nav={receptionNav()}>
        <ErrorText error={mine.error} />
        {mine.desks.length > 0 && (
          <div className="toolbar">
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <span>{t('reception.desk')}</span>
              {mine.desks.length > 1 ? (
                <select className="input" id="desk-pick" value={mine.desk?.id ?? ''} onChange={(e) => mine.choose(e.target.value)} style={{ width: 'auto' }}>
                  {mine.desks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              ) : <b id="desk-pick">{mine.desk?.name}</b>}
            </label>
            <span className="muted small">{mine.departments.length > 0 ? t('reception.serves', { names: mine.departments.map((d) => d.name).join(', ') }) : t('reception.servesNone')}</span>
          </div>
        )}
        {mine.desk ? children(mine.desk, mine.departments) : mine.ready && <div className="empty">{t('reception.noDesk')}</div>}
      </PortalLayout>
    </RequirePosition>
  );
}
