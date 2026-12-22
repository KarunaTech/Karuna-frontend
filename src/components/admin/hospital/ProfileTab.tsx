/* The hospital's own details: organization, subscription, address, registration and licensing, contacts, booking policy. */
import ChangeSubscriptionDialog from '@/components/admin/ChangeSubscriptionDialog';
import { ContactCard, HospitalStatusBadge, SubscriptionDays, SubscriptionTypeBadge, subscriptionLength } from '@/components/admin/HospitalBits';
import { useModal } from '@/components/Modal';
import type { HospitalDto } from '@/dto';
import { t } from '@/i18n';
import { formatAddress } from '@/lib/address';
import { useCountries } from '@/lib/countries';
import { fieldRequired, findCountry } from '@/lib/orgRules';
import { formatDateBoth, nptDate } from '@/lib/time';
import { timeZoneLabel } from '@/lib/timezones';
import Row from './Row';

export default function ProfileTab({ h }: { h: HospitalDto }) {
  const modal = useModal();
  const countries = useCountries();
  const sub = h.subscription;
  const config = countries ? findCountry(countries, h.address.country) : undefined;
  // Registration values in the country's field order, then any stored under keys the country no longer defines.
  const registrations = [
    ...(config?.registrationFields ?? []).filter((f) => h.registrations?.[f.key]).map((f) => ({ key: f.key, label: f.label, value: h.registrations![f.key] })),
    ...Object.entries(h.registrations ?? {}).filter(([k]) => !config?.registrationFields.some((f) => f.key === k)).map(([k, v]) => ({ key: k, label: k, value: v })),
  ];
  const missing = config ? config.registrationFields.filter((f) => fieldRequired(f, h.ownershipType, h.type) && !h.registrations?.[f.key]).map((f) => f.label) : [];
  return (
    <div className="hospital-detail" id="hospital-detail" data-hospital={h.id}>
      <section className="panel" data-section="organization">
        <h3>{t('org.section.identity')}</h3>
        <dl className="kv-grid">
          <Row label={t('platform.f.code')}><b>{h.code}</b></Row>
          <Row label={t('org.displayName')}>{h.name}</Row>
          <Row label={t('org.legalName')}>{h.legalName}</Row>
          <Row label={t('org.type')}>{t(`hospitalType.${h.type}`)}</Row>
          <Row label={t('org.ownership')}>{t(`ownership.${h.ownershipType}`)}{h.ownershipOther ? ` · ${h.ownershipOther}` : ''}</Row>
          <Row label={t('org.website')}>{h.website && <a href={/^https?:/i.test(h.website) ? h.website : `https://${h.website}`} target="_blank" rel="noreferrer">{h.website}</a>}</Row>
          <Row label={t('org.yearEstablished')}>{h.yearEstablished}</Row>
          <Row label={t('consents.status')}><HospitalStatusBadge h={h} /></Row>
          <Row label={t('platform.activatedOn')}>{h.activatedAt && formatDateBoth(nptDate(h.activatedAt))}</Row>
        </dl>
      </section>

      <section className="panel" data-section="subscription">
        <div className="panel-head">
          <h3>{t('platform.col.subscription')}</h3>
          <button className={`btn btn-sm ${sub?.trial ? 'btn-primary' : 'btn-outline'}`} id="change-subscription"
            onClick={() => modal.open((close) => <ChangeSubscriptionDialog hospital={h} onClose={close} />)}>
            {sub?.trial ? t('platform.sub.toPaid') : t('platform.sub.changeBtn')}
          </button>
        </div>
        <dl className="kv-grid">
          <Row label={t('platform.sub.plan')}>{sub && <b>{sub.planName}</b>}</Row>
          <Row label={t('platform.sub.type')}><SubscriptionTypeBadge sub={sub} /></Row>
          <Row label={t('platform.sub.length')}>{sub && subscriptionLength(sub)}</Row>
          {sub?.billingFrequency && <Row label={t('platform.sub.billing')}>{t(`billingFrequency.${sub.billingFrequency}`)}</Row>}
          <Row label={t('platform.sub.period')}>{sub && t('platform.sub.periodValue', { from: formatDateBoth(sub.startsOn), to: formatDateBoth(sub.endsOn) })}</Row>
          <Row label={t('platform.sub.left')}><SubscriptionDays endsOn={sub?.endsOn} /></Row>
        </dl>
        {sub?.trial && <p className="muted small" style={{ margin: '8px 0 0' }} data-trial-note>{t('platform.sub.trialDetailNote')}</p>}
        <h3 style={{ marginTop: 22 }}>{t('platform.f.policy')}</h3>
        <dl className="kv-grid">
          <Row label={t('platform.policy.cancel')}>{t('platform.policy.hours', { hours: h.settings.cancelBeforeHours })}</Row>
          <Row label={t('platform.policy.refund')}>{h.settings.refundPercent}%</Row>
          <Row label={t('platform.policy.hold')}>{t('platform.policy.minutes', { minutes: h.settings.slotHoldMinutes })}</Row>
        </dl>
      </section>

      <section className="panel" data-section="address">
        <h3>{t('org.section.address')}</h3>
        <dl className="kv-grid">
          <Row label={t('platform.f.address')}>{formatAddress(h.address)}</Row>
          <Row label={t('org.businessPhone')}><a href={`tel:${h.phone.replace(/\s/g, '')}`}>{h.phone}</a></Row>
          <Row label={t('org.businessEmail')}>{h.businessEmail && <a href={`mailto:${h.businessEmail}`}>{h.businessEmail}</a>}</Row>
          <Row label={t('org.timeZone')}>{timeZoneLabel(h.timeZone)}</Row>
        </dl>
      </section>

      <section className="panel" data-section="registration">
        <h3>{t('org.section.registration')}</h3>
        {registrations.length ? (
          <dl className="kv-grid">
            {registrations.map((r) => <Row key={r.key} label={r.label}>{r.value}</Row>)}
          </dl>
        ) : <p className="muted" style={{ margin: 0 }}>{t('platform.noRegistrations')}</p>}
        {missing.length > 0 && <p className="notice notice-warn" style={{ margin: '12px 0 0' }} data-registrations-missing>{t('platform.registrationsMissing', { what: missing.join(', ') })}</p>}
        <p className="muted small" style={{ margin: '10px 0 0' }}>{t('platform.registrationsByAdmin')}</p>
      </section>

      <section className="panel" data-section="contacts">
        <h3>{t('platform.f.contacts')}</h3>
        <ContactCard c={h.primaryContact} role="primary" />
        {h.secondaryContact && <ContactCard c={h.secondaryContact} role="secondary" />}
      </section>
    </div>
  );
}
