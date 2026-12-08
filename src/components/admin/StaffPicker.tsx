import { useQuery } from '@tanstack/react-query';
import { api } from '@/api';
import { t } from '@/i18n';
import ErrorText from '../ErrorText';

/** Checkboxes of the staff of one hospital (names, not ids). */
export default function StaffPicker({ hospitalId, selected, onChange }: { hospitalId: string; selected: string[]; onChange: (ids: string[]) => void }) {
  const staff = useQuery({ queryKey: ['hospital', hospitalId, 'staff'], queryFn: () => api.hospital.listStaff({ hospitalId }), enabled: !!hospitalId });
  return (
    <div>
      <ErrorText error={staff.error} />
      <div className="btn-row" id="staff-picker">
        {(staff.data ?? []).map((s) => (
          <label key={s.id} className="chip" style={{ cursor: 'pointer' }}>
            <input type="checkbox" name="deviceUser" value={s.id} checked={selected.includes(s.id)} onChange={(e) => onChange(e.target.checked ? [...selected, s.id] : selected.filter((x) => x !== s.id))} /> {s.name} ({s.username})
          </label>
        ))}
        {staff.isSuccess && staff.data.length === 0 && <span className="muted">{t('devices.noStaff')}</span>}
      </div>
    </div>
  );
}
