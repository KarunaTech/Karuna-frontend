/* Platform admin: one subscription plan's details, with Edit, Deactivate (password required) or Activate, and whether
   the plan is shown on the public "Become our partner" page. Opened by clicking a plan in the list. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/router';
import type { ReactNode } from 'react';
import { api } from '@/api';
import AdminPage from '@/components/admin/AdminPage';
import { durationLabel } from '@/components/admin/HospitalBits';
import PasswordConfirmDialog from '@/components/admin/PasswordConfirmDialog';
import PlanDialog, { PLANS_KEY } from '@/components/admin/PlanDialog';
import ErrorText from '@/components/ErrorText';
import { useModal } from '@/components/Modal';
import { useToast } from '@/components/Toast';
import type { SubscriptionPlanDto } from '@/dto';
import { t } from '@/i18n';
import { fullErrorMessage } from '@/lib/errors';
import { formatNpr } from '@/lib/money';
import { formatDateBoth, nptDate } from '@/lib/time';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <><dt>{label}</dt><dd>{children}</dd></>;
}

export default function PlatformPlan() {
  const router = useRouter();
  const modal = useModal();
  const toast = useToast();
  const queryClient = useQueryClient();
  const id = typeof router.query.id === 'string' ? router.query.id : '';
  const q = useQuery({ queryKey: PLANS_KEY, queryFn: () => api.plans.list() });
  const p = q.data?.find((x) => x.id === id);
  const refresh = () => queryClient.invalidateQueries({ queryKey: PLANS_KEY });
  const onError = (e: unknown) => toast(fullErrorMessage(e), 'error');

  // Switching a plan off asks for the admin's password; switching it back on does not.
  const deactivate = (plan: SubscriptionPlanDto) => modal.open((close) => (
    <PasswordConfirmDialog title={t('plans.deactivateTitle', { name: plan.name })} message={t('plans.deactivateMessage', { name: plan.name, count: plan.hospitalCount })}
      confirmLabel={t('plans.deactivate')} confirmId="confirm-deactivate-plan" onClose={close}
      onConfirm={async (password) => {
        await api.plans.deactivate({ planId: plan.id }, { password });
        refresh();
        toast(t('plans.deactivated', { name: plan.name }), 'success');
      }} />
  ));
  const activate = useMutation({
    mutationFn: () => api.plans.activate({ planId: id }),
    onSuccess: (r) => { refresh(); toast(t('plans.activated', { name: r.name }), 'success'); },
    onError,
  });
  const showOnPartnerPage = useMutation({
    mutationFn: ({ plan, show }: { plan: SubscriptionPlanDto; show: boolean }) => api.plans.update({ planId: plan.id }, { ...plan, showOnPartnerPage: show }),
    onSuccess: (r) => { refresh(); toast(t(r.showOnPartnerPage ? 'plans.partnerPageShown' : 'plans.partnerPageHidden', { name: r.name }), 'success'); },
    onError,
  });

  return (
    <AdminPage position="PLATFORM_ADMIN" title={p?.name ?? t('plans.title')}>
      <div className="toolbar">
        <Link className="btn btn-ghost btn-sm" href="/platform/plans">← {t('plans.title')}</Link>
        {p && (
          <>
            <button className="btn btn-primary" id="edit-plan" onClick={() => modal.open((close) => <PlanDialog plan={p} onClose={close} onDeleted={() => router.replace('/platform/plans')} />)}>{t('platform.edit')}</button>
            <span style={{ flex: 1 }} />
            {p.active
              ? <button className="btn btn-danger-ghost" id="deactivate-plan" onClick={() => deactivate(p)}>{t('plans.deactivate')}</button>
              : <button className="btn btn-primary" id="activate-plan" disabled={activate.isPending} onClick={() => activate.mutate()}>{t('plans.activate')}</button>}
          </>
        )}
      </div>
      <ErrorText error={q.error} />
      {q.data && id && !p && <p className="muted">{t('plans.notFound')}</p>}
      {p && (
        <div className="hospital-detail" id="plan-detail" data-plan={p.id}>
          <section className="panel">
            <h3>{t('plans.details')}</h3>
            <dl className="kv-grid">
              <Row label={t('plans.name')}><b>{p.name}</b></Row>
              <Row label={t('plans.description')}>{p.description ?? <span className="muted">—</span>}</Row>
              <Row label={t('plans.careSetting')}>{p.careSetting === 'OTHER' && p.careSettingOther ? p.careSettingOther : t(`careSetting.${p.careSetting}`)}</Row>
              <Row label={t('plans.price')}>{p.monthlyPricePaisa !== undefined ? formatNpr(p.monthlyPricePaisa) : <span className="muted">—</span>}</Row>
              <Row label={t('plans.lengths')}><div className="plan-chips">{p.durations.map((m) => <span key={m} className="badge b-gray">{durationLabel(m)}</span>)}</div></Row>
              <Row label={t('plans.trial')}>{p.trialDays ? t('plans.trialValue', { n: p.trialDays }) : t('plans.noTrialShort')}</Row>
              <Row label={t('consents.status')}><span className={`badge ${p.active ? 'b-green' : 'b-gray'}`} data-status>{t(p.active ? 'plans.active' : 'plans.inactive')}</span></Row>
              <Row label={t('plans.col.hospitals')}>{p.hospitalCount}</Row>
              <Row label={t('plans.updatedAt')}>{formatDateBoth(nptDate(p.updatedAt))}</Row>
            </dl>
          </section>
          <section className="panel">
            <h3>{t('plans.partnerPage')}</h3>
            <label className="check" style={{ margin: 0 }}>
              <input type="checkbox" id="plan-partner-page" checked={p.showOnPartnerPage} disabled={showOnPartnerPage.isPending}
                onChange={(e) => showOnPartnerPage.mutate({ plan: p, show: e.target.checked })} />
              <span>{t('plans.partnerPageShow')}</span>
            </label>
            {!p.active && p.showOnPartnerPage && <p className="muted small" style={{ margin: '8px 0 0' }}>{t('plans.partnerPageInactive')}</p>}
            <h3 style={{ marginTop: 22 }}>{t('plans.limits')}</h3>
            <dl className="kv-grid">
              <Row label={t('plans.facilityLimit')}>{p.facilityLimit ?? t('plans.ph.unlimited')}</Row>
              <Row label={t('plans.providerLimit')}>{p.providerLimit ?? t('plans.ph.unlimited')}</Row>
            </dl>
            <h3 style={{ marginTop: 22 }}>{t('plans.modules')}</h3>
            <div className="plan-chips">{p.modules.map((m) => <span key={m} className="badge b-blue">{t(`planModule.${m}`)}</span>)}</div>
          </section>
        </div>
      )}
    </AdminPage>
  );
}
