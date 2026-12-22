/* Platform admin: create a hospital (with its client admin login) or edit an existing one. The code is fixed after creation.
   Sections: organization (legal and display name, type, ownership, code), subscription (a plan and length from
   Subscription plans; on edit only when renewing or changing), address and contact details (address in
   the country's layout, time zone, business phone and email), primary contact (verified
   separately; a new hospital goes live once its email is verified), optional secondary contact (verified the same
   way) and, when creating, the client admin login. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ApiError, api } from '@/api';
import type { AddressDto, CreateHospitalResultDto, HospitalDto } from '@/dto';
import { t, type MessageKey } from '@/i18n';
import AddressFields, { EMPTY_ADDRESS, trimAddress } from '../AddressFields';
import ErrorText from '../ErrorText';
import { Modal, useModal } from '../Modal';
import { useToast } from '../Toast';
import { useCountries } from '@/lib/countries';
import { findCountry } from '@/lib/orgRules';
import { bad } from './form';
import ContactVerificationDialog from './ContactVerificationDialog';
import SubscriptionFields, { emptySubscription, subscriptionRequest, type SubscriptionChoice } from './SubscriptionFields';
import ContactPersonFields, { EMPTY_CONTACT, contactFormFrom, contactRequest, type ContactForm } from './ContactPersonFields';
import TimeZoneSelect from './TimeZoneSelect';
import { OrganizationIdentityFields, orgFormFrom, orgIdentityRequest, type OrgForm } from './OrganizationFields';

const fieldMsg = (error: unknown, key: string) => (error instanceof ApiError ? error.fieldErrors?.[key] : undefined);

const grid = { display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' } as const;

/** Without `hospital` the dialog creates a new one; with it, it edits that hospital. */
export default function HospitalDialog({ hospital, onClose }: { hospital?: HospitalDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const editing = !!hospital;
  const [form, setForm] = useState({
    code: hospital?.code ?? '',
    phone: hospital?.phone ?? '',
    businessEmail: hospital?.businessEmail ?? '',
  });
  // A new hospital picks its first subscription; later changes are made from its detail page.
  const [subscription, setSubscription] = useState<SubscriptionChoice>(emptySubscription);
  const [org, setOrg] = useState<OrgForm>(orgFormFrom(hospital));
  const countries = useCountries();
  const [address, setAddress] = useState<AddressDto>(hospital?.address ?? EMPTY_ADDRESS);
  const [primary, setPrimary] = useState<ContactForm>(contactFormFrom(hospital?.primaryContact));
  const modal = useModal();
  const country = countries && findCountry(countries, address.country);
  const [secondary, setSecondary] = useState<ContactForm | null>(hospital?.secondaryContact ? contactFormFrom(hospital.secondaryContact) : null);
  // Empty = the country's first time zone.
  const [timeZone, setTimeZone] = useState(hospital?.timeZone ?? '');
  const zone = timeZone || country?.timeZones[0] || '';
  const [result, setResult] = useState<CreateHospitalResultDto | null>(null);
  // The client admin has the same fields as the primary contact; "Same as primary contact" copies them all while ticked.
  const [adminForm, setAdminForm] = useState<ContactForm>(EMPTY_CONTACT);
  const [adminSame, setAdminSame] = useState(false);
  const admin = adminSame ? primary : adminForm;

  const details = () => ({
    ...orgIdentityRequest(org),
    address: trimAddress(address),
    phone: form.phone.trim(),
    businessEmail: form.businessEmail.trim() || undefined,
    timeZone: zone,
    primaryContact: contactRequest(primary, country),
    secondaryContact: secondary ? contactRequest(secondary, country) : undefined,
  });
  const save = useMutation({
    mutationFn: async () => {
      const sub = subscriptionRequest(subscription);
      if (hospital) return { updated: await api.hospital.update({ hospitalId: hospital.id }, details()) };
      return { created: await api.hospital.create({ ...details(), code: form.code.trim(), subscription: sub, admin: contactRequest(admin, country) }) };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['platform', 'hospitals'] });
      queryClient.invalidateQueries({ queryKey: ['public'] });
      if (r.updated) {
        toast(t('platform.updated', { name: r.updated.name }), 'success');
        onClose();
        return;
      }
      toast(t('platform.created', { name: r.created!.hospital.name }), 'success');
      setResult(r.created!);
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
        <p className="notice" id="awaiting-verification">{t('platform.awaitingVerification', { email: result.hospital.primaryContact.email })}</p>
        <div className="panel" id="initial-credentials">
          <p><b>{t('login.email')}:</b> {result.admin.email}</p>
          <p><b>{t('login.password')}:</b> <code>{result.initialPassword}</code></p>
          <p className="muted small">{t('platform.shownOnce')}</p>
        </div>
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.done')}</button>
          <button type="button" className="btn btn-primary" id="verify-now" onClick={() => {
            onClose();
            modal.open((close) => <ContactVerificationDialog hospitalId={result.hospital.id} onClose={close} />);
          }}>{t('platform.verifyNow')}</button>
        </div>
      </Modal>
    );
  }

  const input = (key: keyof typeof form, label: MessageKey, inputType = 'text', disabled = false, optional = false) => (
    <label key={key} className="field"><span>{t(label)}{optional ? <small className="muted"> ({t('org.optional')})</small> : !disabled && <b className="req" aria-hidden="true"> *</b>}</span>
      <input className="input" name={key} type={inputType} value={form[key]} onChange={set(key)} disabled={disabled} {...bad(save.error, key)} />
      {fieldMsg(save.error, key) && <small className="field-error">{fieldMsg(save.error, key)}</small>}
    </label>
  );
  return (
    <Modal title={hospital ? t('platform.editTitle', { name: hospital.name }) : t('platform.newHospital')} wide>
      <form id="hospital-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 14 }}>
        <OrganizationIdentityFields value={org} onChange={setOrg} error={save.error} afterName={input('code', 'platform.f.code', 'text', editing)} />
        {!editing && (
          <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }} data-section="subscription">
            <legend style={{ fontWeight: 600, marginBottom: 6 }}>{t('platform.col.subscription')}</legend>
            <SubscriptionFields value={subscription} onChange={setSubscription} error={save.error} />
          </fieldset>
        )}
        <AddressFields field="address" value={address} onChange={setAddress} error={save.error} title={t('org.section.address')} configuredOnly />
        <div style={grid} data-org-contact>
          <label className="field"><span>{t('org.timeZone')}<b className="req" aria-hidden="true"> *</b></span>
            <TimeZoneSelect name="timeZone" value={zone} onChange={setTimeZone} countryZones={country?.timeZones ?? []} countryName={country?.name} invalid={bad(save.error, 'timeZone')} />
            {fieldMsg(save.error, 'timeZone') && <small className="field-error">{fieldMsg(save.error, 'timeZone')}</small>}
          </label>
          {input('phone', 'org.businessPhone', 'tel')}
          {input('businessEmail', 'org.businessEmail', 'email', false, true)}
        </div>
        <ContactPersonFields value={primary} onChange={setPrimary} country={country} error={save.error} saved={hospital?.primaryContact} />
        {secondary ? (
          <ContactPersonFields field="secondaryContact" title={t('platform.section.secondary')} value={secondary} onChange={setSecondary} country={country}
            error={save.error} saved={hospital?.secondaryContact} onRemove={() => setSecondary(null)} />
        ) : (
          <div>
            <button type="button" id="add-secondary" className="btn btn-outline btn-sm" onClick={() => setSecondary(EMPTY_CONTACT)}>+ {t('platform.addSecondary')}</button>
          </div>
        )}
        {!editing && (
          <ContactPersonFields field="admin" title={t('platform.section.admin')} value={admin} onChange={setAdminForm} country={country} error={save.error} readOnly={adminSame}>
            <label className="check" style={{ marginBottom: 10 }}>
              <input type="checkbox" id="admin-same-as-primary" checked={adminSame}
                onChange={(e) => { if (!e.target.checked) setAdminForm(primary); setAdminSame(e.target.checked); }} />
              <span>{t('platform.adminSameAsPrimary')}</span>
            </label>
          </ContactPersonFields>
        )}
        <ErrorText error={save.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" id="hospital-create" className="btn btn-primary" disabled={save.isPending}>{t(editing ? 'common.save' : 'platform.create')}</button>
        </div>
      </form>
    </Modal>
  );
}
