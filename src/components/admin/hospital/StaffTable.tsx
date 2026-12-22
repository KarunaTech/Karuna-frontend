/* Staff of a hospital (or of one department of it); a row opens the person's details. */
import { useModal } from '@/components/Modal';
import type { StaffDto } from '@/dto';
import { t } from '@/i18n';
import StaffDetails from './StaffDetails';
import type { HospitalStructure } from './structure';

export default function StaffTable({ people, data, headUserId }: { people: StaffDto[]; data: HospitalStructure; headUserId?: string }) {
  const modal = useModal();
  const deskName = (id: string) => data.desks.find((d) => d.id === id)?.name ?? id;
  return (
    <div className="table-wrap">
      <table className="table staff-table" data-table="staff">
        <thead><tr><th>{t('platform.f.name')}</th><th>{t('staff.positions')}</th><th>{t('contact.email')}</th><th>{t('contact.phone')}</th><th>{t('desks.worksAt')}</th><th>{t('consents.status')}</th></tr></thead>
        <tbody>
          {people.map((s) => (
            <tr key={s.id} data-staff={s.id} className={`row-link ${s.active ? '' : 'dim'}`} onClick={() => modal.open(() => <StaffDetails person={s} data={data} />)}>
              <td><button type="button" className="link-btn"><b>{s.name}</b></button>{s.id === headUserId && <> <span className="badge b-blue">{t('dept.head')}</span></>}{s.designation && <><br /><small className="muted">{s.designation}</small></>}</td>
              <td>{s.positions.map((r) => <span key={r} className="badge b-outline" style={{ marginRight: 4 }}>{t(`position.${r}`)}</span>)}</td>
              <td>{s.email || '—'}</td>
              <td>{s.phone ?? '—'}</td>
              <td>{s.deskIds.map(deskName).join(', ') || '—'}</td>
              <td><span className={`badge ${s.active ? 'b-green' : 'b-gray'}`}>{s.active ? t('common.active') : t('common.inactive')}</span></td>
            </tr>
          ))}
          {people.length === 0 && <tr><td colSpan={6} className="muted">{t('staff.none')}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
