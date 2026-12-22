/* Platform admin: one onboarding request (details and review actions) and the approve dialog that creates the hospital. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api } from '@/api';
import type { AddressDto, ApprovePartnerResultDto, PartnerContactDto, PartnerRequestDto, PartnerRequestStatus } from '@/dto';
import { t, type MessageKey } from '@/i18n';
import { useCountries } from '@/lib/countries';
import { splitName, splitPhone } from '@/lib/contact';
import { findCountry } from '@/lib/orgRules';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';
import { OrganizationIdentityFields, orgFormFrom, orgIdentityRequest, type OrgForm } from './OrganizationFields';
import ErrorText from '../ErrorText';
import { Modal, useModal } from '../Modal';
import { useToast } from '../Toast';
import { bad } from './form';
import ContactVerificationDialog from './ContactVerificationDialog';
import NoteDialog from './NoteDialog';
import TimeZoneSelect from './TimeZoneSelect';
import AddressFields, { EMPTY_ADDRESS, trimAddress } from '../AddressFields';
import SubscriptionFields, { choiceFor, emptySubscription, subscriptionRequest, usePlans, type SubscriptionChoice } from './SubscriptionFields';
import ContactPersonFields, { contactFormFrom, contactRequest, type ContactForm } from './ContactPersonFields';

export const PARTNER_STATUS_CLASS: Record<PartnerRequestStatus, string> = {
  SUBMITTED: 'b-blue',
  IN_REVIEW: 'b-amber',
  APPROVED: 'b-green',
  REJECTED: 'b-gray',
};

export const PartnerStatusBadge = ({ status }: { status: PartnerRequestStatus }) => (
  <span className={`badge ${PARTNER_STATUS_CLASS[status]}`}>{t(`partnerStatus.${status}`)}</span>
);

/** "2083 Poush 1 (16 Dec 2026), 3:40 PM" in Nepal time. */
export const formatInstant = (iso: string) => `${formatDateBoth(nptDate(iso))}, ${nptTime(iso)}`;

/** Suggested hospital code: initials of the first three words, e.g. "Phewa Eye Hospital" → "PEH". */
export function suggestCode(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter((w) => w && !['AND', 'OF', 'THE'].includes(w));
  const code = words.length >= 3 ? words.slice(0, 3).map((w) => w[0]).join('') : (words.join('')).slice(0, 3);
  return code;
}

const QUERY_KEY = ['platform', 'partners'] as const;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (<><dt>{label}</dt><dd>{children}</dd></>);
}

/** A label of the public form, without its required mark. */
const formLabel = (key: MessageKey) => t(key).replace(/ \*$/, '');

function ContactRows({ c }: { c: PartnerContactDto }) {
  return (
    <dl className="partner-dl">
      <Row label={formLabel('partner.f.contactName')}>{c.name}</Row>
      <Row label={formLabel('partner.f.contactPhone')}><a href={`tel:${c.phone}`}>{c.phone}</a></Row>
      <Row label={formLabel('partner.f.contactEmail')}><a href={`mailto:${c.email}`}>{c.email}</a></Row>
    </dl>
  );
}

/** Details of one request, in the sections, fields and order of the public form (`pages/partner.tsx`); reads it from the queue query so it updates after each action. */
export function PartnerRequestDialog({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const modal = useModal();
  const list = useQuery({ queryKey: QUERY_KEY, queryFn: () => api.partners.list() });
  const hospitals = useQuery({ queryKey: ['platform', 'hospitals'], queryFn: () => api.hospital.list() });
  const r = list.data?.find((x) => x.id === requestId);
  if (!r) return <Modal title={t('partners.title')}><ErrorText error={list.error} />{list.isPending && <p className="muted">{t('common.loading')}</p>}</Modal>;

  const open = r.status === 'SUBMITTED' || r.status === 'IN_REVIEW';
  const none = t('partners.notGiven');
  const hospital = r.hospitalId ? hospitals.data?.find((h) => h.id === r.hospitalId) : undefined;

  const setStatus = (status: 'IN_REVIEW' | 'REJECTED') => modal.open((close) => (
    <NoteDialog
      title={t(status === 'REJECTED' ? 'partners.rejectTitle' : 'partners.markReviewTitle', { ref: r.reference })}
      message={t(status === 'REJECTED' ? 'partners.rejectText' : 'partners.markReviewText')}
      label={t(status === 'REJECTED' ? 'partners.rejectNote' : 'partners.reviewNote')}
      required={status === 'REJECTED'}
      danger={status === 'REJECTED'}
      submitLabel={t(status === 'REJECTED' ? 'partners.reject' : 'partners.markReview')}
      onSubmit={async (note) => {
        await api.partners.setStatus({ requestId: r.id }, { status, note: note || undefined });
        toast(t('partners.reviewed', { ref: r.reference }), 'success');
        await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      }}
      onClose={close}
    />
  ));

  return (
    <Modal title={t('partners.detailTitle', { ref: r.reference, org: r.organizationName })} wide>
      <div className="partner-detail" data-request={r.id}>
        <div className="partner-detail-top">
          <PartnerStatusBadge status={r.status} />
          <span className="muted small">{t('partners.d.received', { date: formatInstant(r.submittedAt) })}</span>
        </div>
        <section data-section="organization">
          <h3 className="partner-detail-h">{t('partner.form.section1')}</h3>
          <dl className="partner-dl">
            <Row label={formLabel('partner.f.organizationName')}><b>{r.organizationName}</b></Row>
            <Row label={formLabel('partner.f.type')}>{t(`hospitalType.${r.type}`)}</Row>
            <Row label={formLabel('partner.f.registrationNumber')}>{r.registrationNumber}</Row>
            <Row label={formLabel('partner.f.website')}>{r.website ?? none}</Row>
          </dl>
        </section>
        <section data-section="location">
          <h3 className="partner-detail-h">{t('partner.form.section2')}</h3>
          <dl className="partner-dl">
            <Row label={t('address.country')}>{r.address.country}</Row>
            <Row label={t('address.stateFixed')}>{r.address.state || none}</Row>
            <Row label={t('address.cityFixed')}>{r.address.city}</Row>
            <Row label={t('address.street')}>{r.address.street}</Row>
          </dl>
        </section>
        <section data-section="contacts">
          <h3 className="partner-detail-h">{t('partner.form.section3')}</h3>
          <h4>{formLabel('partner.f.primary')}</h4>
          <ContactRows c={r.primaryContact} />
          {r.secondaryContact && <><h4>{t('partner.f.secondary')}</h4><ContactRows c={r.secondaryContact} /></>}
        </section>
        {r.reviewedAt && (
          <section data-section="review">
            <h3 className="partner-detail-h">{t('partners.d.review')}</h3>
            <div>{t('partners.d.reviewedBy', { status: t(`partnerStatus.${r.status}`), name: r.reviewedByName ?? none, date: formatInstant(r.reviewedAt) })}</div>
            {r.reviewNote && <div className="partner-message">{r.reviewNote}</div>}
            {r.hospitalId && <div><b>{t('partners.d.hospital', { code: hospital?.code ?? r.hospitalId })}</b></div>}
          </section>
        )}
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
          {r.status === 'SUBMITTED' && <button type="button" className="btn btn-secondary" id="partner-mark-review" onClick={() => setStatus('IN_REVIEW')}>{t('partners.markReview')}</button>}
          {open && <button type="button" className="btn btn-danger-ghost" id="partner-reject" onClick={() => setStatus('REJECTED')}>{t('partners.reject')}</button>}
          {open && <button type="button" className="btn btn-primary" id="partner-approve" onClick={() => modal.open((close) => <ApprovePartnerDialog request={r} onClose={close} />)}>{t('partners.approve')}</button>}
        </div>
      </div>
    </Modal>
  );
}

/** Asks for the hospital code and the client admin login, then creates the hospital; shows the one-time password. */
export function ApprovePartnerDialog({ request, onClose }: { request: PartnerRequestDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({
    code: suggestCode(request.organizationName),
    adminName: request.primaryContact.name,
    adminEmail: request.primaryContact.email,
    // The website form no longer asks for these; older requests may have them. The phone defaults to the contact's mobile.
    phone: request.phone ?? request.primaryContact.phone,
    businessEmail: request.email ?? '',
    note: '',
  });
  // Organization profile, prefilled from the request; ownership and any other registration fields of the country
  // are asked here. The request's license number and tax id go in the country's first fields of those kinds once
  // the country configuration has loaded.
  const [org, setOrg] = useState<OrgForm>(orgFormFrom({
    legalName: request.organizationName,
    name: request.organizationName,
    type: request.type,
    website: request.website,
  }));
  const countries = useCountries();
  // The applicant gave only line 1, country, state and city; the approver completes the rest.
  const [address, setAddress] = useState<AddressDto>({ ...EMPTY_ADDRESS, ...request.address });
  const config = countries && findCountry(countries, address.country);
  // The applicant's contact, split into the primary-contact fields; the approver adds the designation.
  const [primary, setPrimary] = useState<ContactForm>(() => ({
    ...contactFormFrom({ ...splitName(request.primaryContact.name), email: request.primaryContact.email }),
    mobile: request.primaryContact.phone,
  }));
  // The request's secondary contact, if any, the same way; the approver may remove it.
  const [secondary, setSecondary] = useState<ContactForm | null>(() => request.secondaryContact ? {
    ...contactFormFrom({ ...splitName(request.secondaryContact.name), email: request.secondaryContact.email }),
    mobile: request.secondaryContact.phone,
  } : null);
  // Empty = the country's first time zone.
  const [timeZone, setTimeZone] = useState('');
  const zone = timeZone || config?.timeZones[0] || '';
  const [prefilled, setPrefilled] = useState(false);
  if (config && !prefilled) {
    setPrefilled(true);
    setPrimary((p) => ({ ...p, ...splitPhone(request.primaryContact.phone, config.dialCode) }));
    if (request.secondaryContact) {
      const phone = request.secondaryContact.phone;
      setSecondary((s) => s && ({ ...s, ...splitPhone(phone, config.dialCode) }));
    }
  }
  // The plan the applicant asked for, for 12 months where offered, once the plans have loaded.
  const plans = usePlans();
  const [subscription, setSubscription] = useState<SubscriptionChoice>(emptySubscription);
  const [planPrefilled, setPlanPrefilled] = useState(false);
  if (plans && !planPrefilled) {
    setPlanPrefilled(true);
    setSubscription(choiceFor(plans, t(`partnerPlan.${request.plan}`)));
  }
  const [result, setResult] = useState<ApprovePartnerResultDto | null>(null);
  const modal = useModal();
  const save = useMutation({
    mutationFn: () => api.partners.approve({ requestId: request.id }, {
      // Registrations are left to the client admin; the server carries over the applicant's license and tax numbers.
      ...orgIdentityRequest(org),
      primaryContact: contactRequest(primary, config),
      secondaryContact: secondary ? contactRequest(secondary, config) : null,
      timeZone: zone,
      subscription: subscriptionRequest(subscription),
      phone: form.phone.trim(),
      businessEmail: form.businessEmail.trim(),
      address: trimAddress(address),
      code: form.code.trim(),
      adminName: form.adminName.trim(),
      adminEmail: form.adminEmail.trim(),
      note: form.note.trim() || undefined,
    }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['platform', 'hospitals'] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
      toast(t('partners.approved', { org: r.hospital.name }), 'success');
      setResult(r);
    },
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  if (result) {
    return (
      <Modal title={t('platform.createdTitle')}>
        <p>{t('platform.adminCreated', { name: result.admin.name })}</p>
        <p className="notice">{t('platform.awaitingVerification', { email: result.hospital.primaryContact.email })}</p>
        <div className="panel" id="initial-credentials">
          <p><b>{t('platform.f.code')}:</b> {result.hospital.code}</p>
          <p><b>{t('login.email')}:</b> {result.admin.email}</p>
          <p><b>{t('login.password')}:</b> <code>{result.initialPassword}</code></p>
          <p className="muted small">{t('platform.shownOnce')}</p>
        </div>
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.done')}</button>
          <button type="button" className="btn btn-primary" onClick={() => {
            onClose();
            modal.open((close) => <ContactVerificationDialog hospitalId={result.hospital.id} onClose={close} />);
          }}>{t('platform.verifyNow')}</button>
        </div>
      </Modal>
    );
  }

  const input = (k: 'code' | 'adminName' | 'adminEmail', label: Parameters<typeof t>[0], type = 'text') => (
    <label className="field"><span>{t(label)}</span>
      <input className="input" name={k} type={type} value={form[k]} onChange={set(k)} {...bad(save.error, k)} />
    </label>
  );
  return (
    <Modal title={t('partners.approveTitle', { ref: request.reference })} wide>
      <form id="partner-approve-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 14 }}>
        <p className="muted" style={{ margin: 0 }}>{t('partners.approveText', { org: request.organizationName })}</p>
        <OrganizationIdentityFields value={org} onChange={setOrg} error={save.error} afterName={input('code', 'platform.f.code')} />
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }} data-section="subscription">
          <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t('platform.col.subscription')}</legend>
          <SubscriptionFields value={subscription} onChange={setSubscription} error={save.error} />
        </fieldset>
        <AddressFields field="address" value={address} onChange={setAddress} error={save.error} title={t('org.section.address')} />
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }} data-org-contact>
          <label className="field"><span>{t('org.timeZone')}<b className="req" aria-hidden="true"> *</b></span>
            <TimeZoneSelect name="timeZone" value={zone} onChange={setTimeZone} countryZones={config?.timeZones ?? []} countryName={config?.name} invalid={bad(save.error, 'timeZone')} />
          </label>
          <label className="field"><span>{t('org.businessPhone')}<b className="req" aria-hidden="true"> *</b></span>
            <input className="input" name="phone" type="tel" value={form.phone} onChange={set('phone')} {...bad(save.error, 'phone')} />
          </label>
          <label className="field"><span>{t('org.businessEmail')}<small className="muted"> ({t('org.optional')})</small></span>
            <input className="input" name="businessEmail" type="email" value={form.businessEmail} onChange={set('businessEmail')} {...bad(save.error, 'businessEmail')} />
          </label>
        </div>
        <ContactPersonFields value={primary} onChange={setPrimary} country={config} error={save.error} />
        {secondary && (
          <ContactPersonFields field="secondaryContact" title={t('platform.section.secondary')} value={secondary} onChange={setSecondary} country={config}
            error={save.error} onRemove={() => setSecondary(null)} />
        )}
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 10 }}>
          <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t('platform.section.admin')}</legend>
          {input('adminName', 'platform.f.adminName')}
          {input('adminEmail', 'platform.f.adminEmail', 'email')}
        </fieldset>
        <label className="field"><span>{t('partners.approveNote')}</span>
          <textarea className="input" name="note" rows={2} value={form.note} onChange={set('note')} />
        </label>
        <ErrorText error={save.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="btn btn-primary" id="partner-approve-submit" disabled={save.isPending}>{t('partners.approve')}</button>
        </div>
      </form>
    </Modal>
  );
}
