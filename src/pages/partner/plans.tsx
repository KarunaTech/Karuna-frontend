/* Public: every subscription plan shown to partners, in full. Reached from "View all plans" on Become our partner. */
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/api';
import ErrorText from '@/components/ErrorText';
import PlanCard, { PUBLIC_PLANS_KEY } from '@/components/PlanCard';
import { t } from '@/i18n';

export default function PartnerPlansPage() {
  const q = useQuery({ queryKey: PUBLIC_PLANS_KEY, queryFn: () => api.plans.listPublic() });
  return (
    <section className="container section" aria-labelledby="all-plans-title">
      <Link className="btn btn-ghost btn-sm" href="/partner">← {t('nav.partner')}</Link>
      <div className="section-title" style={{ marginTop: 18 }}>
        <span className="kicker">{t('partner.plans.kicker')}</span>
        <h1 id="all-plans-title">{t('partner.plans.allTitle')}</h1>
      </div>
      <ErrorText error={q.error} />
      {q.data?.length === 0 && <p className="muted">{t('partner.plans.none')}</p>}
      <div className="partner-plans" id="all-plans">
        {(q.data ?? []).map((p, i) => <PlanCard key={p.id} plan={p} applyHref="/partner#apply" delay={(i % 3) * 90} full />)}
      </div>
    </section>
  );
}
