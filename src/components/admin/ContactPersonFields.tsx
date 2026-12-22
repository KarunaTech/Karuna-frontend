/* A contact person of the organization, primary or secondary (platform admin): first, middle and last name,
   designation, email, mobile with its dialing code kept apart, and preferred language. The dialing code and language
   follow the address country's configuration until changed here. When editing, each channel shows its verification
   status. */
import type { ReactNode } from 'react';
import { ApiError } from '@/api';
import { CONTACT_LANGUAGES, type ContactLanguage, type ContactVerificationDto, type CountryConfigDto, type OrganizationContactDto, type OrganizationContactRequest } from '@/dto';
import { t } from '@/i18n';
import { DESIGNATIONS, phoneDigits } from '@/lib/contact';
import { formatDateBoth, nptDate, nptTime } from '@/lib/time';
import { bad } from './form';

export interface ContactForm {
  firstName: string;
  middleName: string;
  lastName: string;
  designation: string;
  email: string;
  /** Empty = the country's dialing code. */
  dialCode: string;
  mobile: string;
  /** Empty = the country's default language. */
  preferredLanguage: ContactLanguage | '';
}

export const EMPTY_CONTACT: ContactForm = { firstName: '', middleName: '', lastName: '', designation: '', email: '', dialCode: '', mobile: '', preferredLanguage: '' };

export function contactFormFrom(c?: Partial<OrganizationContactDto>): ContactForm {
  return {
    firstName: c?.firstName ?? '', middleName: c?.middleName ?? '', lastName: c?.lastName ?? '', designation: c?.designation ?? '',
    email: c?.email ?? '', dialCode: c?.dialCode ?? '', mobile: c?.mobile ?? '', preferredLanguage: c?.preferredLanguage ?? '',
  };
}

/** The request for the form; an empty dialing code or language is left to the server's country default. */
export function contactRequest(f: ContactForm, country: CountryConfigDto | undefined): OrganizationContactRequest {
  const out: OrganizationContactRequest = {
    firstName: f.firstName.trim(), lastName: f.lastName.trim(), designation: f.designation.trim(), email: f.email.trim(),
    mobile: phoneDigits(f.mobile), dialCode: f.dialCode.trim() || country?.dialCode || undefined,
    preferredLanguage: f.preferredLanguage || country?.defaultLanguage || undefined,
  };
  if (f.middleName.trim()) out.middleName = f.middleName.trim();
  return out;
}

const formatInstant = (iso: string) => `${formatDateBoth(nptDate(iso))}, ${nptTime(iso)}`;

const STATUS_CLASS = { VERIFIED: 'b-green', PENDING: 'b-amber', UNVERIFIED: 'b-gray' } as const;

/** "Verified 2 Mar 2025, 10:55" style badge. */
export function VerificationBadge({ v, compact = false }: { v: ContactVerificationDto; compact?: boolean }) {
  const when = v.status === 'VERIFIED' ? v.verifiedAt : v.status === 'PENDING' ? v.sentAt : undefined;
  return (
    <span className={`badge ${STATUS_CLASS[v.status]}`} data-verification={v.status} title={when ? formatInstant(when) : undefined}>
      {t(`verification.${v.status}`)}{when && !compact ? ` · ${formatInstant(when)}` : ''}
    </span>
  );
}

const grid = { display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' } as const;

export default function ContactPersonFields({ field: name = 'primaryContact', title, value, onChange, country, error, saved, onRemove, readOnly = false, children }: {
  /** Request field: `primaryContact`, `secondaryContact` or `admin` (errors are keyed `<field>.firstName`, ...). */
  field?: 'primaryContact' | 'secondaryContact' | 'admin';
  /** Shows the values without letting them be changed (e.g. the client admin "Same as primary contact"). */
  readOnly?: boolean;
  /** Shown under the legend, above the fields. */
  children?: ReactNode;
  /** Legend; defaults to "Primary contact". */
  title?: string;
  /** Shows a Remove button (optional secondary contact). */
  onRemove?: () => void;
  value: ContactForm;
  onChange: (f: ContactForm) => void;
  /** Configuration of the address country (dialing code and default language). */
  country: CountryConfigDto | undefined;
  error: unknown;
  /** The stored contact, when editing: its verification is shown while the email / mobile are unchanged. */
  saved?: OrganizationContactDto;
}) {
  const set = (k: keyof ContactForm) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  const key = (k: string) => `${name}.${k}`;
  const primary = name === 'primaryContact';
  const msg = (k: string) => (error instanceof ApiError ? error.fieldErrors?.[key(k)] : undefined);
  const field = (k: keyof ContactForm, label: ReactNode, control: ReactNode, hint?: string, extra?: ReactNode) => (
    <label className="field" key={k} title={hint}>
      <span>{label}</span>
      {control}
      {extra}
      {msg(k) && <small className="field-error">{msg(k)}</small>}
    </label>
  );
  const req = <b className="req" aria-hidden="true"> *</b>;
  const opt = <small className="muted"> ({t('org.optional')})</small>;
  const input = (k: keyof ContactForm, type = 'text', props: Record<string, string> = {}) => (
    <input className="input" name={key(k)} type={type} value={value[k]} onChange={set(k)} readOnly={readOnly} {...props} {...bad(error, key(k))} />
  );
  const dialCode = value.dialCode || country?.dialCode || '';
  const language = value.preferredLanguage || country?.defaultLanguage || 'en';
  const emailSame = saved && saved.email.toLowerCase() === value.email.trim().toLowerCase();
  const mobileSame = saved && saved.dialCode === dialCode && saved.mobile === phoneDigits(value.mobile);
  const status = (show: boolean | undefined, v: ContactVerificationDto | undefined) =>
    saved && (show && v ? <VerificationBadge v={v} /> : <span className="badge b-gray">{t('verification.willReset')}</span>);

  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }} data-contact={primary ? 'primary' : name === 'admin' ? 'admin' : 'secondary'}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>{title ?? t('platform.section.primary')}</legend>
      {children}
      <div style={grid}>
        {field('firstName', <>{t('contact.firstName')}{req}</>, input('firstName', 'text', { autoComplete: 'given-name' }))}
        {field('middleName', <>{t('contact.middleName')}{opt}</>, input('middleName', 'text', { autoComplete: 'additional-name' }))}
        {field('lastName', <>{t('contact.lastName')}{req}</>, input('lastName', 'text', { autoComplete: 'family-name' }))}
        {field('designation', <>{t('contact.designation')}{req}</>, input('designation', 'text', { list: `${name}-designations`, placeholder: t('contact.designationPlaceholder') }), t('contact.designationHint'))}
        {field('email', <>{t('contact.email')}{req}</>, input('email', 'email', { autoComplete: 'email' }), primary ? t('contact.emailHint') : name === 'admin' ? t('contact.emailHintAdmin') : t('contact.emailHintSecondary'), status(emailSame, saved?.verification.email))}
        <div className="field" data-mobile style={{ gridColumn: "span 2" }}>
          <span>{t('contact.mobile')}{req}</span>
          <div className="dial-row">
            <input className="input dial-code" name={key('dialCode')} aria-label={t('contact.dialCode')} value={dialCode} placeholder="+977" readOnly={readOnly}
              onChange={(e) => onChange({ ...value, dialCode: e.target.value })} {...bad(error, key('dialCode'))} />
            <input className="input" name={key('mobile')} type="tel" inputMode="tel" aria-label={t('contact.mobileNumber')} autoComplete="tel-national" value={value.mobile} onChange={set('mobile')} readOnly={readOnly} {...bad(error, key('mobile'))} />
          </div>
          {status(mobileSame, saved?.verification.mobile)}
          {(msg('dialCode') || msg('mobile')) && <small className="field-error">{msg('dialCode') ?? msg('mobile')}</small>}
        </div>
        {field('preferredLanguage', <>{t('contact.language')}{req}</>, (
          <select className="input" name={key('preferredLanguage')} value={language} onChange={set('preferredLanguage')} disabled={readOnly} {...bad(error, key('preferredLanguage'))}>
            {CONTACT_LANGUAGES.map((l) => <option key={l} value={l}>{t(`language.${l}`)}</option>)}
          </select>
        ), value.preferredLanguage || !country ? undefined : t('contact.languageDefault', { country: country.name }))}
      </div>
      <datalist id={`${name}-designations`}>{DESIGNATIONS.map((d) => <option key={d} value={d} />)}</datalist>
      {onRemove && <button type="button" className="btn btn-ghost btn-sm" data-remove-contact onClick={onRemove} style={{ marginTop: 6, justifySelf: 'start' }}>{t('platform.removeSecondary')}</button>}
    </fieldset>
  );
}
