/* Platform admin: hospitals, plus the demo reset. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, isMockMode } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import ConfirmAction from '@/components/admin/ConfirmAction';
import HospitalDialog from '@/components/admin/HospitalDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import { t } from '@/i18n';
import { formatAddress } from '@/lib/address';

export default function PlatformHospitals() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const list = useQuery({ queryKey: ['platform', 'hospitals'], queryFn: () => api.hospital.list() });
  const reset = useMutation({
    mutationFn: () => api.admin.resetDemo(),
    onSuccess: () => {
      toast(t('platform.resetDone'), 'success');
      queryClient.invalidateQueries();
    },
  });
  const hospitals = list.data ?? [];

  return (
    <AdminPage position="PLATFORM_ADMIN" title={t('platform.nav.hospitals')}>
      <div className="stats">
        <div className="stat"><b>{hospitals.length}</b><span>{t('platform.stat.hospitals')}</span></div>
        <div className="stat"><b>{hospitals.filter((h) => h.active).length}</b><span>{t('platform.stat.active')}</span></div>
      </div>
      <div className="toolbar">
        <button className="btn btn-primary" id="new-hospital" onClick={() => modal.open((close) => <HospitalDialog onClose={close} />)}>{t('platform.newHospital')}</button>
        {isMockMode() && (
          <button className="btn btn-ghost" id="reset-demo-admin" onClick={() => modal.open((close) => (
            <ConfirmAction title={t('platform.resetTitle')} message={t('platform.resetMessage')} confirmLabel={t('platform.reset')} confirmId="reset-confirm" onConfirm={() => reset.mutateAsync()} onClose={close} />
          ))}>{t('platform.reset')}</button>
        )}
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table" id="hospitals-table">
            <thead><tr>
              <th>{t('platform.f.code')}</th><th>{t('platform.f.name')}</th><th>{t('platform.f.type')}</th><th>{t('platform.f.address')}</th><th>{t('platform.f.phone')}</th><th>{t('platform.f.contacts')}</th>
              <th>{t('platform.f.policy')}</th><th>{t('consents.status')}</th><th />
            </tr></thead>
            <tbody>
              {hospitals.map((h) => (
                <tr key={h.id} data-hospital={h.id}>
                  <td><b>{h.code}</b></td>
                  <td>{h.name}</td>
                  <td>{t(`hospitalType.${h.type}`)}</td>
                  <td>{formatAddress(h.address)}</td>
                  <td>{h.phone}</td>
                  <td data-contacts>
                    {[h.primaryContact, h.secondaryContact].filter((c) => !!c).map((c, i) => (
                      <div key={i}><b>{c!.name}</b> <small className="muted">({t(i === 0 ? 'platform.contact.primary' : 'platform.contact.secondary')})</small><br /><small>{c!.phone} · {c!.email}</small></div>
                    ))}
                  </td>
                  <td>{t('platform.policyValue', { percent: h.settings.refundPercent, hours: h.settings.cancelBeforeHours })}</td>
                  <td><span className={`badge ${h.active ? 'b-green' : 'b-gray'}`}>{h.active ? t('common.active') : t('common.inactive')}</span></td>
                  <td className="right"><button className="btn btn-ghost btn-sm" data-edit-hospital onClick={() => modal.open((close) => <HospitalDialog hospital={h} onClose={close} />)}>{t('platform.edit')}</button></td>
                </tr>
              ))}
              {list.isSuccess && hospitals.length === 0 && <tr><td colSpan={9} className="muted">{t('platform.noHospitals')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
