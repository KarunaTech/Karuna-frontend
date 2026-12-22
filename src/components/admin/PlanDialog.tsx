/* Platform admin: create or edit a subscription plan: name, description, monthly price, healthcare setting, modules,
   facility and licensed provider limits, free trial, and the lengths it can be chosen for. A plan no hospital holds
   can be deleted. Deactivating, and showing an existing plan on the partner page, are on the plan's own page. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, api } from '@/api';
import { CARE_SETTINGS, MAX_TRIAL_DAYS, PLAN_DURATIONS, PLAN_MODULES, type CareSetting, type PlanModule, type SubscriptionPlanDto } from '@/dto';
import { t } from '@/i18n';
import { toPaisa } from '@/lib/money';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { bad } from './form';
import { durationLabel } from './HospitalBits';

export const PLANS_KEY = ['platform', 'plans'] as const;

const fieldMsg = (error: unknown, key: string) => (error instanceof ApiError ? error.fieldErrors?.[key] : undefined);
const plain = { border: 0, padding: 0, margin: 0 } as const;
const grid = { display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' } as const;
/** Whole numbers only; blank is allowed (no limit / no price). */
const WHOLE = /^\d+$/;

export default function PlanDialog({ plan, onClose, onDeleted }: { plan?: SubscriptionPlanDto; onClose: () => void; onDeleted?: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(plan?.name ?? '');
  const [description, setDescription] = useState(plan?.description ?? '');
  const [price, setPrice] = useState(plan?.monthlyPricePaisa !== undefined ? String(plan.monthlyPricePaisa / 100) : '');
  const [careSetting, setCareSetting] = useState<CareSetting | ''>(plan?.careSetting ?? '');
  const [careSettingOther, setCareSettingOther] = useState(plan?.careSettingOther ?? '');
  const [modules, setModules] = useState<PlanModule[]>(plan?.modules ?? ['APPOINTMENTS', 'FRONT_DESK', 'BILLING']);
  const [facilityLimit, setFacilityLimit] = useState(plan?.facilityLimit !== undefined ? String(plan.facilityLimit) : '');
  const [providerLimit, setProviderLimit] = useState(plan?.providerLimit !== undefined ? String(plan.providerLimit) : '');
  const [trial, setTrial] = useState(!!plan?.trialDays);
  const [trialDays, setTrialDays] = useState(String(plan?.trialDays ?? 14));
  const [durations, setDurations] = useState<number[]>(plan?.durations ?? [12]);
  const [onPartnerPage, setOnPartnerPage] = useState(false);
  // Checks done here because the server only sees numbers.
  const [local, setLocal] = useState<Record<string, string>>({});

  const done = (message: string) => {
    queryClient.invalidateQueries({ queryKey: PLANS_KEY });
    toast(message, 'success');
    onClose();
  };
  const num = (s: string) => (s.trim() === '' ? undefined : Number(s.trim()));
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name, description: description.trim() || undefined, durations,
        monthlyPricePaisa: price.trim() ? toPaisa(price.trim()) : undefined,
        careSetting: careSetting as CareSetting,
        careSettingOther: careSetting === 'OTHER' ? careSettingOther.trim() : undefined,
        modules,
        facilityLimit: num(facilityLimit),
        providerLimit: num(providerLimit),
        trialDays: trial ? num(trialDays) : undefined,
        // Set here for a new plan only; left out, an edit keeps the plan's setting.
        showOnPartnerPage: plan ? undefined : onPartnerPage,
      };
      return plan ? api.plans.update({ planId: plan.id }, body) : api.plans.create(body);
    },
    onSuccess: (p) => done(t(plan ? 'plans.updated' : 'plans.created', { name: p.name })),
  });
  const remove = useMutation({
    mutationFn: () => api.plans.remove({ planId: plan!.id }),
    onSuccess: () => { done(t('plans.deleted', { name: plan!.name })); onDeleted?.(); },
  });
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (price.trim() && !/^\d+(\.\d{1,2})?$/.test(price.trim())) errs.monthlyPricePaisa = t('plans.priceInvalid');
    for (const [k, v] of [['facilityLimit', facilityLimit], ['providerLimit', providerLimit]] as const) {
      if (v.trim() && (!WHOLE.test(v.trim()) || Number(v) < 1)) errs[k] = t('plans.limitInvalid');
    }
    if (trial && !WHOLE.test(trialDays.trim())) errs.trialDays = t('plans.trialInvalid', { max: MAX_TRIAL_DAYS });
    if (!careSetting) errs.careSetting = t('plans.careSettingRequired');
    else if (careSetting === 'OTHER' && !careSettingOther.trim()) errs.careSettingOther = t('plans.careSettingOtherRequired');
    setLocal(errs);
    if (Object.keys(errs).length === 0) save.mutate();
  };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const msg = (key: string) => local[key] ?? fieldMsg(save.error, key);
  const err = (key: string) => msg(key) && <small className="field-error">{msg(key)}</small>;
  const invalid = (key: string) => (local[key] ? { 'aria-invalid': true as const } : bad(save.error, key));
  const section = (title: string, children: ReactNode, attr?: Record<string, string>) => (
    <fieldset className="field" style={plain} {...attr}>
      <legend style={{ fontWeight: 600, marginBottom: 8 }}>{title}</legend>
      {children}
    </fieldset>
  );

  return (
    <Modal title={plan ? t('plans.editTitle', { name: plan.name }) : t('plans.new')} wide>
      <form id="plan-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 18 }}>
        <div style={grid}>
          <label className="field"><span>{t('plans.name')}<b className="req" aria-hidden="true"> *</b></span>
            <input className="input" name="name" value={name} placeholder={t('plans.ph.name')} onChange={(e) => setName(e.target.value)} {...bad(save.error, 'name')} />
            {err('name')}
          </label>
          <label className="field"><span>{t('plans.price')} <small className="muted">({t('org.optional')})</small></span>
            <input className="input" name="monthlyPrice" inputMode="decimal" value={price} placeholder={t('plans.ph.price')} onChange={(e) => setPrice(e.target.value)} {...invalid('monthlyPricePaisa')} />
            {err('monthlyPricePaisa')}
          </label>
        </div>
        <label className="field"><span>{t('plans.description')} <small className="muted">({t('org.optional')})</small></span>
          <textarea className="input" name="description" rows={2} value={description} placeholder={t('plans.ph.description')} onChange={(e) => setDescription(e.target.value)} {...bad(save.error, 'description')} />
          {err('description')}
        </label>

        {section(`${t('plans.careSetting')} *`, (
          <>
            <div className={`plan-settings${msg('careSetting') ? ' is-invalid' : ''}`} role="radiogroup" aria-required="true">
              {CARE_SETTINGS.map((s) => (
                <label key={s} className={`cf-kind-opt${careSetting === s ? ' is-on' : ''}`}>
                  <input type="radio" name="careSetting" value={s} checked={careSetting === s} onChange={() => setCareSetting(s)} />
                  <b>{t(`careSetting.${s}`)}</b>
                  <small className="muted">{t(`careSetting.${s}.hint`)}</small>
                </label>
              ))}
            </div>
            {careSetting === 'OTHER' && (
              <label className="field" style={{ marginTop: 10 }}><span>{t('plans.careSettingOther')}<b className="req" aria-hidden="true"> *</b></span>
                <input className="input" name="careSettingOther" value={careSettingOther} placeholder={t('plans.ph.careSettingOther')} onChange={(e) => setCareSettingOther(e.target.value)} {...invalid('careSettingOther')} />
                {err('careSettingOther')}
              </label>
            )}
            {err('careSetting')}
          </>
        ), { 'data-care-setting': '' })}

        {section(t('plans.modules'), (
          <>
            <div className="plan-lengths">
              {PLAN_MODULES.map((m) => (
                <label key={m} className={`plan-length${modules.includes(m) ? ' is-on' : ''}`}>
                  <input type="checkbox" name="modules" value={m} checked={modules.includes(m)} onChange={() => setModules((l) => toggle(l, m))} />
                  {t(`planModule.${m}`)}
                </label>
              ))}
            </div>
            {err('modules')}
          </>
        ), { 'data-modules': '' })}

        {section(t('plans.limits'), (
          <div style={grid}>
            <label className="field"><span>{t('plans.facilityLimit')}</span>
              <input className="input" name="facilityLimit" inputMode="numeric" value={facilityLimit} placeholder={t('plans.ph.unlimited')} onChange={(e) => setFacilityLimit(e.target.value)} {...invalid('facilityLimit')} />
              {err('facilityLimit')}
            </label>
            <label className="field"><span>{t('plans.providerLimit')}</span>
              <input className="input" name="providerLimit" inputMode="numeric" value={providerLimit} placeholder={t('plans.ph.unlimited')} onChange={(e) => setProviderLimit(e.target.value)} {...invalid('providerLimit')} />
              {err('providerLimit')}
            </label>
          </div>
        ))}

        {section(t('plans.trial'), (
          <div style={{ display: 'grid', gap: 8 }}>
            <label className="check" style={{ margin: 0 }}>
              <input type="checkbox" id="plan-trial" checked={trial} onChange={(e) => setTrial(e.target.checked)} />
              <span>{t('plans.trialOffer')}</span>
            </label>
            {trial && (
              <label className="field" style={{ maxWidth: 220 }}><span>{t('plans.trialDays')}<b className="req" aria-hidden="true"> *</b></span>
                <input className="input" name="trialDays" inputMode="numeric" value={trialDays} onChange={(e) => setTrialDays(e.target.value)} {...invalid('trialDays')} />
                {err('trialDays')}
              </label>
            )}
          </div>
        ), { 'data-trial': '' })}

        {section(`${t('plans.lengths')} *`, (
          <>
            <div className="plan-lengths">
              {PLAN_DURATIONS.map((m) => (
                <label key={m} className={`plan-length${durations.includes(m) ? ' is-on' : ''}`}>
                  <input type="checkbox" name="durations" value={m} checked={durations.includes(m)} onChange={() => setDurations((d) => toggle(d, m).sort((a, b) => a - b))} />
                  {durationLabel(m)}
                </label>
              ))}
            </div>
            {err('durations')}
          </>
        ), { 'data-durations': '' })}

        {!plan && section(t('plans.partnerPage'), (
          <label className="check" style={{ margin: 0 }}>
            <input type="checkbox" id="plan-partner-page" checked={onPartnerPage} onChange={(e) => setOnPartnerPage(e.target.checked)} />
            <span>{t('plans.partnerPageShow')}</span>
          </label>
        ))}

        <ErrorText error={save.error ?? remove.error} />
        <div className="btn-row" style={{ justifyContent: 'space-between' }}>
          <span>
            {plan && plan.hospitalCount === 0 && (
              <button type="button" id="plan-delete" className="btn btn-danger-ghost" disabled={remove.isPending} onClick={() => remove.mutate()}>{t('plans.delete')}</button>
            )}
          </span>
          <span className="btn-row">
            <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
            <button type="submit" id="plan-save" className="btn btn-primary" disabled={save.isPending}>{t(plan ? 'common.save' : 'plans.create')}</button>
          </span>
        </div>
      </form>
    </Modal>
  );
}
