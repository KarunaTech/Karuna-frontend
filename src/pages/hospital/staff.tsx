/* Client admin: staff logins of this hospital. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import StaffDialog from '@/components/admin/StaffDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import type { StaffDto } from '@/dto';
import { t } from '@/i18n';
import { useDepartments, useDesks, useHospitalId, useStaff } from '@/lib/hospital-data';

export default function HospitalStaff() {
  const hospitalId = useHospitalId();
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const staff = useStaff();
  const departments = useDepartments();
  const desks = useDesks();
  const setActive = useMutation({
    mutationFn: (v: { person: StaffDto; active: boolean }) => api.hospital.updateStaff({ hospitalId, userId: v.person.id }, { active: v.active }),
    onSuccess: (s) => {
      toast(t(s.active ? 'staff.activated' : 'staff.deactivated', { name: s.name }), 'success');
      queryClient.invalidateQueries({ queryKey: ['hospital', hospitalId] });
    },
  });
  const deskName = (id: string) => desks.data?.find((d) => d.id === id)?.name ?? id;
  const open = (person?: StaffDto) => modal.open((close) => <StaffDialog person={person} departments={departments.data ?? []} desks={desks.data ?? []} onClose={close} />);

  return (
    <AdminPage position="CLIENT_ADMIN" title={t('hospital.nav.staff')}>
      <div className="toolbar">
        <button className="btn btn-primary" id="new-staff" disabled={!departments.data || !desks.data} onClick={() => open()}>{t('staff.new')}</button>
      </div>
      <ErrorText error={staff.error ?? setActive.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('platform.f.name')}</th><th>{t('login.username')}</th><th>{t('contact.email')}</th><th>{t('staff.positions')}</th><th>{t('desks.worksAt')}</th><th>{t('consents.status')}</th><th /></tr></thead>
            <tbody>
              {(staff.data ?? []).map((s) => (
                <tr key={s.id} data-staff={s.id} className={s.active ? '' : 'dim'}>
                  <td><b>{s.name}</b></td>
                  <td>{s.username}</td>
                  <td>{s.email || '—'}{s.address && <><br /><small className="muted">{s.address.city}</small></>}</td>
                  <td>{s.positions.map((r) => <span key={r} className="badge b-outline" style={{ marginRight: 4 }}>{t(`position.${r}`)}</span>)}</td>
                  <td>{s.deskIds.map(deskName).join(', ') || '—'}</td>
                  <td><span className={`badge ${s.active ? 'b-green' : 'b-gray'}`}>{s.active ? t('common.active') : t('common.inactive')}</span></td>
                  <td className="right">
                    <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn btn-ghost btn-sm" data-edit onClick={() => open(s)}>{t('staff.edit')}</button>
                      <button className="btn btn-ghost btn-sm" data-toggle disabled={setActive.isPending} onClick={() => setActive.mutate({ person: s, active: !s.active })}>{t(s.active ? 'staff.deactivate' : 'staff.activate')}</button>
                    </div>
                  </td>
                </tr>
              ))}
              {staff.isSuccess && staff.data.length === 0 && <tr><td colSpan={7} className="muted">{t('staff.none')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
