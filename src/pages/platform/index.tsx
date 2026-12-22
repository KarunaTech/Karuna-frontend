/* Platform admin: the hospital list (a short summary per hospital; a row opens its detail page), plus the demo reset. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, isMockMode } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { HospitalStatusBadge, SubscriptionDays, SubscriptionNote } from '@/components/admin/HospitalBits';
import { contactName, fullMobile } from '@/lib/contact';
import ConfirmAction from '@/components/admin/ConfirmAction';
import HospitalDialog from '@/components/admin/HospitalDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import { t } from '@/i18n';

export default function PlatformHospitals() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const router = useRouter();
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
              <th>{t('platform.f.name')}</th><th>{t('platform.f.type')}</th><th>{t('platform.col.country')}</th><th>{t('platform.col.city')}</th>
              <th>{t('platform.col.contact')}</th><th>{t('platform.col.contactPhone')}</th><th>{t('platform.col.subscription')}</th><th>{t('consents.status')}</th>
            </tr></thead>
            <tbody>
              {hospitals.map((h) => {
                const href = `/platform/hospitals/${encodeURIComponent(h.id)}`;
                return (
                  <tr key={h.id} data-hospital={h.id} className="row-link" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) router.push(href); }}>
                    <td><Link href={href} data-open-hospital><b>{h.name}</b></Link><br /><small className="muted">{h.code}</small></td>
                    <td>{t(`hospitalType.${h.type}`)}</td>
                    <td>{h.address.country}</td>
                    <td>{h.address.city}</td>
                    <td data-contact>{contactName(h.primaryContact)}</td>
                    <td className="nowrap">{fullMobile(h.primaryContact)}</td>
                    <td><SubscriptionDays endsOn={h.subscription?.endsOn} /><br /><SubscriptionNote sub={h.subscription} /></td>
                    <td><HospitalStatusBadge h={h} /></td>
                  </tr>
                );
              })}
              {list.isSuccess && hospitals.length === 0 && <tr><td colSpan={8} className="muted">{t('platform.noHospitals')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
