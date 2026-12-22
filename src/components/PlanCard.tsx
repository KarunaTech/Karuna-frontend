/* A subscription plan on the public partner pages. The plans page (`full`) adds modules and lengths. */
import Link from 'next/link';
import type { PublicPlanDto } from '@/dto';
import { t } from '@/i18n';
import { formatNpr } from '@/lib/money';
import { durationLabel } from './admin/HospitalBits';
import type { CSSVars } from './patient/nav';

export const PUBLIC_PLANS_KEY = ['public', 'plans'] as const;

export default function PlanCard({ plan: p, applyHref, delay = 0, full = false }: { plan: PublicPlanDto; applyHref: string; delay?: number; full?: boolean }) {
  const setting = p.careSetting === 'OTHER' && p.careSettingOther ? p.careSettingOther : t(`careSetting.${p.careSetting}`);
  return (
    <div className="plan-card reveal" data-plan={p.id} style={{ '--d': `${delay}ms` } as CSSVars}>
      <span className="kicker">{p.careSetting === 'BOTH' ? t('partner.plans.both') : setting}</span>
      <h3>{p.name}</h3>
      <div className="plan-price">
        {p.monthlyPricePaisa !== undefined ? <><b>{formatNpr(p.monthlyPricePaisa)}</b> / {t('plans.perMonth')}</> : t('partner.plans.askPrice')}
      </div>
      {p.description && <p>{p.description}</p>}
      <ul className="plan-points">
        <li>{p.facilityLimit === undefined ? t('plans.anyFacilities') : p.facilityLimit === 1 ? t('plans.facility') : t('plans.facilities', { n: p.facilityLimit })}</li>
        <li>{p.providerLimit === undefined ? t('plans.anyProviders') : p.providerLimit === 1 ? t('plans.provider') : t('plans.providers', { n: p.providerLimit })}</li>
        {p.trialDays && <li>{t('plans.trialShort', { n: p.trialDays })}</li>}
        {full && p.modules.map((m) => <li key={m}>{t(`planModule.${m}`)}</li>)}
      </ul>
      {full && <div className="plan-chips">{p.durations.map((m) => <span key={m} className="badge b-gray">{durationLabel(m)}</span>)}</div>}
      <Link className="btn btn-outline" href={applyHref}>{t('partner.ctaApply')}</Link>
    </div>
  );
}
