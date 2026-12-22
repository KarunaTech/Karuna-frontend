/* Small pieces shared by the platform hospital list and a hospital's detail page. */
import type { HospitalDto, HospitalSubscriptionDto, OrganizationContactDto } from '@/dto';
import { formatDateBoth, nptToday } from '@/lib/time';
import { t } from '@/i18n';
import { contactName, fullMobile } from '@/lib/contact';
import { durationParts, subscriptionDaysLeft } from '@/lib/subscription';
import { VerificationBadge } from './ContactPersonFields';

/** `12` → "1 year", `6` → "6 months". */
export function durationLabel(months: number): string {
  const { n, unit } = durationParts(months);
  return unit === 'year' ? (n === 1 ? t('plans.dur.year') : t('plans.dur.years', { n })) : n === 1 ? t('plans.dur.month') : t('plans.dur.months', { n });
}

/** A subscription's length: a trial's days, or a paid period's months or years. */
export function subscriptionLength(sub: HospitalSubscriptionDto): string {
  return sub.trial ? t('platform.sub.trialLength', { n: sub.trialDays ?? 0 }) : durationLabel(sub.months ?? 0);
}

/** "Free trial" or "Paid". */
export function SubscriptionTypeBadge({ sub }: { sub?: HospitalSubscriptionDto }) {
  if (!sub) return null;
  return <span className={`badge ${sub.trial ? 'b-amber' : 'b-blue'}`} data-sub-type={sub.trial ? 'TRIAL' : 'PAID'}>{sub.trial ? t('platform.sub.typeTrial') : t('platform.sub.typePaid')}</span>;
}

/** Under the days left: the plan name, and whether it is a free trial or not started yet. */
export function SubscriptionNote({ sub }: { sub?: HospitalSubscriptionDto }) {
  if (!sub) return null;
  const extra = sub.startsOn > nptToday() ? t('platform.sub.startsIn', { date: formatDateBoth(sub.startsOn) }) : '';
  return (
    <small className="muted" data-sub-note>
      {sub.planName}{sub.trial && <> · <span data-sub-trial>{t('platform.sub.typeTrial')}</span></>}{extra && <> · <span data-sub-extra>{extra}</span></>}
    </small>
  );
}

/** Active, inactive, or still waiting for the primary contact's email to be verified. */
export function HospitalStatusBadge({ h }: { h: HospitalDto }) {
  return (
    <span className={`badge ${h.active ? 'b-green' : h.activatedAt ? 'b-gray' : 'b-amber'}`} data-status>
      {h.active ? t('common.active') : h.activatedAt ? t('common.inactive') : t('platform.awaiting')}
    </span>
  );
}

/** Days left on the subscription: green with more than 30, amber up to the last day, red once it has ended. */
export function SubscriptionDays({ endsOn }: { endsOn?: string }) {
  if (!endsOn) return <span className="muted">—</span>;
  const days = subscriptionDaysLeft(endsOn);
  const cls = days < 0 ? 'b-red' : days <= 30 ? 'b-amber' : 'b-green';
  const text = days < 0 ? t('platform.sub.expired', { n: -days }) : days === 0 ? t('platform.sub.today') : t(days === 1 ? 'platform.sub.day' : 'platform.sub.days', { n: days });
  return <span className={`badge ${cls}`} data-days-left={days}>{text}</span>;
}

/** A contact's name, designation, email and mobile, each with its verification status. */
export function ContactCard({ c, role }: { c: OrganizationContactDto; role: 'primary' | 'secondary' }) {
  return (
    <div className="contact-card" data-contact-cell={role}>
      <span className="kicker">{t(role === 'primary' ? 'platform.section.primary' : 'platform.section.secondary')}</span>
      <b>{contactName(c)}</b>
      <small className="muted">{c.designation} · {t(`language.${c.preferredLanguage}`)}</small>
      <span><a href={`mailto:${c.email}`}>{c.email}</a> <VerificationBadge compact v={c.verification.email} /></span>
      <span><a href={`tel:${fullMobile(c).replace(/\s/g, '')}`}>{fullMobile(c)}</a> <VerificationBadge compact v={c.verification.mobile} /></span>
    </div>
  );
}
