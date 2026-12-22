/* Platform admin: subscription plans. Each plan has a monthly price and the lengths it can be chosen for; new
   hospitals (and renewals) pick a plan and a length from here. Clicking a plan opens its page, where it is edited, deactivated and shown on or hidden from the partner page. */
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import { durationLabel } from '@/components/admin/HospitalBits';
import PlanDialog, { PLANS_KEY } from '@/components/admin/PlanDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';

export default function PlatformPlans() {
  const router = useRouter();
  const modal = useModal();
  const list = useQuery({ queryKey: PLANS_KEY, queryFn: () => api.plans.list() });
  const rows = list.data ?? [];

  return (
    <AdminPage position="PLATFORM_ADMIN" title={t('plans.title')}>
      <p className="muted" style={{ marginTop: 0, maxWidth: 760 }}>{t('plans.intro')}</p>
      <div className="toolbar">
        <button className="btn btn-primary" id="new-plan" onClick={() => modal.open((close) => <PlanDialog onClose={close} />)}>{t('plans.new')}</button>
      </div>
      <ErrorText error={list.error} />
      <div className="panel">
        <div className="table-wrap">
          <table className="table" id="plans-table">
            <thead><tr>
              <th>{t('plans.col.plan')}</th><th>{t('plans.col.priceLimits')}</th><th>{t('plans.col.includes')}</th>
              <th>{t('plans.col.lengthsTrial')}</th><th>{t('plans.col.hospitals')}</th><th>{t('consents.status')}</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && !list.isLoading && <tr><td colSpan={6} className="muted">{t('plans.none')}</td></tr>}
              {rows.map((p) => (
                <tr key={p.id} data-plan={p.id} className="row-link" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) router.push(`/platform/plans/${encodeURIComponent(p.id)}`); }}>
                  <td style={{ minWidth: 180 }}>
                    <Link href={`/platform/plans/${encodeURIComponent(p.id)}`} data-open-plan><b>{p.name}</b></Link><br />
                    <span className="badge b-blue" data-care-setting>{p.careSetting === 'OTHER' && p.careSettingOther ? p.careSettingOther : t(`careSetting.${p.careSetting}`)}</span>
                    {p.description && <><br /><small className="muted">{p.description}</small></>}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {p.monthlyPricePaisa !== undefined ? <>{formatNpr(p.monthlyPricePaisa)}<small className="muted"> / {t('plans.perMonth')}</small></> : <span className="muted">—</span>}
                    <div className="plan-meta muted" style={{ marginTop: 4 }} data-limits>
                      <span>{p.facilityLimit === undefined ? t('plans.anyFacilities') : p.facilityLimit === 1 ? t('plans.facility') : t('plans.facilities', { n: p.facilityLimit })}</span>
                      <span>{p.providerLimit === undefined ? t('plans.anyProviders') : p.providerLimit === 1 ? t('plans.provider') : t('plans.providers', { n: p.providerLimit })}</span>
                    </div>
                  </td>
                  <td style={{ minWidth: 180, maxWidth: 230 }}><small data-modules>{p.modules.map((m) => t(`planModule.${m}`)).join(', ')}</small></td>
                  <td>
                    <div className="plan-chips">{p.durations.map((m) => <span key={m} className="badge b-gray">{durationLabel(m)}</span>)}</div>
                    <small className="muted" style={{ display: 'block', marginTop: 6 }} data-trial>{p.trialDays ? t('plans.trialShort', { n: p.trialDays }) : t('plans.noTrialShort')}</small>
                  </td>
                  <td>{p.hospitalCount}</td>
                  <td>{p.active ? <span className="badge b-green">{t('plans.active')}</span> : <span className="badge b-gray">{t('plans.inactive')}</span>}
                    <small className="muted" style={{ display: 'block', marginTop: 6 }} data-partner-page={p.active && p.showOnPartnerPage}>{t(p.active && p.showOnPartnerPage ? 'plans.partnerPageOn' : 'plans.partnerPageOff')}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminPage>
  );
}
