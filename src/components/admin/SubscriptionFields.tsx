/* Choosing a hospital's subscription: one of the active plans (from Subscription plans), then either its free trial
   (the plan sets the length; nothing paid follows on its own) or a paid subscription for one of the plan's lengths,
   and the start date. The end date is worked out and shown, not typed. */
import { useQuery } from '@tanstack/react-query';
import { ApiError, api } from '@/api';
import type { BillingFrequency, ChooseSubscriptionRequest, SubscriptionPlanDto } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';
import { BILLING_MONTHS, addDaysIso, billingOptions, isIsoDate, subscriptionEnd } from '@/lib/subscription';
import { formatDateBoth, nptToday } from '@/lib/time';
import { bad } from './form';
import { durationLabel } from './HospitalBits';
import { PLANS_KEY } from './PlanDialog';

/** A choice still being filled in: no plan, or no length yet. */
export interface SubscriptionChoice { planId: string; kind: 'PAID' | 'TRIAL'; months: number | ''; billing: BillingFrequency; startsOn: string }

export const emptySubscription = (): SubscriptionChoice => ({ planId: '', kind: 'PAID', months: '', billing: 'MONTHLY', startsOn: nptToday() });

/** The request body for a choice (blank parts go to the server, which names what is missing). */
export const subscriptionRequest = (c: SubscriptionChoice): ChooseSubscriptionRequest => (c.kind === 'TRIAL'
  ? { planId: c.planId, trial: true, startsOn: c.startsOn || undefined }
  : { planId: c.planId, months: Number(c.months) || 0, billingFrequency: c.billing, startsOn: c.startsOn || undefined });

/** `billing` where it fits the length, else monthly. */
const fitBilling = (billing: BillingFrequency, months: number | '') => (billingOptions(Number(months)).includes(billing) ? billing : 'MONTHLY');

/** Last day of a choice: the trial's last day, or the paid period's. */
export function choiceEnd(c: SubscriptionChoice, plan: SubscriptionPlanDto | undefined): string | undefined {
  if (!plan || !isIsoDate(c.startsOn)) return undefined;
  if (c.kind === 'TRIAL') return plan.trialDays ? addDaysIso(c.startsOn, plan.trialDays - 1) : undefined;
  return c.months === '' ? undefined : subscriptionEnd(c.startsOn, c.months);
}

const fieldMsg = (error: unknown, key: string) => (error instanceof ApiError ? error.fieldErrors?.[key] : undefined);

/** The plan list for pickers. */
export function usePlans(): SubscriptionPlanDto[] | undefined {
  return useQuery({ queryKey: PLANS_KEY, queryFn: () => api.plans.list() }).data;
}

/** The default length of a plan: 12 months where offered, else its shortest. */
export const defaultMonths = (plan: SubscriptionPlanDto) => (plan.durations.includes(12) ? 12 : plan.durations[0]);

/** The active plan named like `name` (e.g. the plan a partner asked for), paid, from today; else nothing chosen. */
export function choiceFor(plans: SubscriptionPlanDto[] | undefined, name?: string): SubscriptionChoice {
  const plan = plans?.find((p) => p.active && p.name.toLowerCase() === name?.toLowerCase());
  return plan ? { ...emptySubscription(), planId: plan.id, months: defaultMonths(plan) } : emptySubscription();
}

export default function SubscriptionFields({ value, onChange, error, currentPlanId, trialAllowed = true }: {
  value: SubscriptionChoice;
  onChange: (v: SubscriptionChoice) => void;
  error: unknown;
  /** The hospital's present plan: still offered here after it was deactivated. */
  currentPlanId?: string;
  /** False once a hospital has had a subscription: a free trial is only for the first one. */
  trialAllowed?: boolean;
}) {
  const plans = usePlans();
  const choosable = (plans ?? []).filter((p) => p.active || p.id === currentPlanId);
  const plan = choosable.find((p) => p.id === value.planId);
  const canTrial = trialAllowed && !!plan?.trialDays;
  const endsOn = choiceEnd(value, plan);
  const pickPlan = (planId: string) => {
    const next = choosable.find((p) => p.id === planId);
    // Keep the length when the new plan offers it, else its default; a trial only if the new plan has one.
    const months = !next ? '' : next.durations.includes(Number(value.months)) ? value.months : defaultMonths(next);
    const kind = value.kind === 'TRIAL' && trialAllowed && next?.trialDays ? 'TRIAL' : 'PAID';
    onChange({ ...value, planId, months, kind, billing: fitBilling(value.billing, months) });
  };
  const msg = (k: string) => fieldMsg(error, `subscription.${k}`) && <small className="field-error">{fieldMsg(error, `subscription.${k}`)}</small>;
  const limits = plan && [
    plan.careSetting === 'OTHER' && plan.careSettingOther ? plan.careSettingOther : t(`careSetting.${plan.careSetting}`),
    plan.facilityLimit === undefined ? t('plans.anyFacilities') : plan.facilityLimit === 1 ? t('plans.facility') : t('plans.facilities', { n: plan.facilityLimit }),
    plan.providerLimit === undefined ? t('plans.anyProviders') : plan.providerLimit === 1 ? t('plans.provider') : t('plans.providers', { n: plan.providerLimit }),
    plan.modules.map((m) => t(`planModule.${m}`)).join(', '),
  ].join(' · ');

  return (
    <div className="sub-pick" data-subscription>
      <label className="field" style={{ gridColumn: '1 / -1' }}><span>{t('platform.sub.plan')}<b className="req" aria-hidden="true"> *</b></span>
        <select className="input" name="subscription.planId" value={value.planId} onChange={(e) => pickPlan(e.target.value)} {...bad(error, 'subscription.planId')}>
          <option value="">{t('platform.sub.choosePlan')}</option>
          {choosable.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}{p.monthlyPricePaisa !== undefined ? ` · ${formatNpr(p.monthlyPricePaisa)} / ${t('plans.perMonth')}` : ''}
              {p.trialDays ? ` · ${t('plans.trialShort', { n: p.trialDays })}` : ''}{p.active ? '' : ` (${t('platform.sub.inactive')})`}
            </option>
          ))}
        </select>
        {msg('planId')}
      </label>
      {plans && choosable.length === 0 && <p className="sub-pick-note field-error">{t('platform.sub.noPlans')}</p>}
      {plan && <p className="sub-pick-note muted" data-plan-summary>{limits}</p>}

      {/* Then: paid or the plan's free trial, the start date and the length. */}
      {plan && (
        <>
          <div className="sub-pick-note sub-kinds" role="radiogroup" aria-label={t('platform.sub.type')}>
            <label className={`cf-kind-opt${value.kind === 'PAID' ? ' is-on' : ''}`}>
              <input type="radio" name="subscription.kind" value="PAID" checked={value.kind === 'PAID'} onChange={() => onChange({ ...value, kind: 'PAID', months: value.months || defaultMonths(plan) })} />
              <b>{t('platform.sub.paid')}</b>
              <small className="muted">{t('platform.sub.paidHint')}</small>
            </label>
            <label className={`cf-kind-opt${value.kind === 'TRIAL' ? ' is-on' : ''}${canTrial ? '' : ' is-disabled'}`}>
              <input type="radio" name="subscription.kind" value="TRIAL" disabled={!canTrial} checked={value.kind === 'TRIAL'} onChange={() => onChange({ ...value, kind: 'TRIAL' })} />
              <b>{plan.trialDays ? t('platform.sub.trialOption', { n: plan.trialDays }) : t('platform.sub.trial')}</b>
              <small className="muted">{!plan.trialDays ? t('platform.sub.noTrial') : !trialAllowed ? t('platform.sub.trialUsed') : t('platform.sub.trialHint')}</small>
            </label>
          </div>
          {msg('trial')}
          <label className="field"><span>{t('platform.sub.startsOn')}<b className="req" aria-hidden="true"> *</b></span>
            <input className="input" type="date" name="subscription.startsOn" value={value.startsOn} onChange={(e) => onChange({ ...value, startsOn: e.target.value })} {...bad(error, 'subscription.startsOn')} />
            {msg('startsOn')}
          </label>
          <label className="field"><span>{t('platform.sub.length')}<b className="req" aria-hidden="true"> *</b></span>
            {value.kind === 'TRIAL' ? (
              // The plan sets the trial's length.
              <input className="input" name="subscription.trialDays" value={t('plans.trialValue', { n: plan.trialDays ?? 0 })} readOnly title={t('platform.sub.trialLengthFixed')} />
            ) : (
              <select className="input" name="subscription.months" value={value.months} onChange={(e) => { const months = Number(e.target.value) || ''; onChange({ ...value, months, billing: fitBilling(value.billing, months) }); }} {...bad(error, 'subscription.months')}>
                {plan.durations.map((m) => <option key={m} value={m}>{durationLabel(m)}</option>)}
              </select>
            )}
            {value.kind === 'TRIAL' ? <small className="field-hint">{t('platform.sub.trialLengthFixed')}</small> : msg('months')}
          </label>
          {value.kind === 'PAID' && (
            <label className="field"><span>{t('platform.sub.billing')}<b className="req" aria-hidden="true"> *</b></span>
              <select className="input" name="subscription.billingFrequency" value={value.billing} onChange={(e) => onChange({ ...value, billing: e.target.value as BillingFrequency })} {...bad(error, 'subscription.billingFrequency')}>
                {billingOptions(Number(value.months)).map((f) => <option key={f} value={f}>{t(`billingFrequency.${f}`)}</option>)}
              </select>
              {msg('billingFrequency')}
            </label>
          )}
          {endsOn && (
            <p className={`sub-pick-note${value.kind === 'TRIAL' ? ' notice notice-warn' : ''}`} style={{ margin: 0 }} data-sub-runs>
              {value.kind === 'TRIAL'
                ? t('platform.sub.trialRuns', { from: formatDateBoth(value.startsOn), to: formatDateBoth(endsOn) })
                : t('platform.sub.runs', { from: formatDateBoth(value.startsOn), to: formatDateBoth(endsOn) })}
              {value.kind === 'PAID' && plan.monthlyPricePaisa !== undefined && (
                <> {t(`platform.sub.bill.${value.billing}`, { amount: formatNpr(plan.monthlyPricePaisa * BILLING_MONTHS[value.billing]) })}</>
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
