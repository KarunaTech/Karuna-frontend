/* Organization profile inputs. Who the organization is (legal and display name, code, type, ownership) is filled in
   by the platform admin (hospital form, partner approval). How it is registered is filled in by the client admin
   (Settings): the registration and licensing fields come from the address country's configuration (Platform →
   Countries), and which are required follows the ownership and organization type. */
import type { ReactNode } from 'react';
import { ApiError } from '@/api';
import { HOSPITAL_TYPES, OWNERSHIP_TYPES, type CountryConfigDto, type HospitalDto, type HospitalType, type OrganizationProfileDto, type OwnershipType, type RegistrationFieldDto, type UpdateRegistrationsRequest } from '@/dto';
import { t, type MessageKey } from '@/i18n';
import { fieldRequired } from '@/lib/orgRules';
import { bad } from './form';

export interface OrgForm {
  legalName: string;
  name: string;
  type: HospitalType | '';
  ownershipType: OwnershipType | '';
  ownershipOther: string;
  /** Values of the country's registration fields, by key. */
  registrations: Record<string, string>;
  website: string;
  yearEstablished: string;
}

/** Form values from an existing hospital (or blank). */
export function orgFormFrom(h?: Partial<HospitalDto>): OrgForm {
  return {
    legalName: h?.legalName ?? '',
    name: h?.name ?? '',
    type: h?.type ?? '',
    ownershipType: h?.ownershipType ?? '',
    ownershipOther: h?.ownershipOther ?? '',
    registrations: { ...h?.registrations },
    website: h?.website ?? '',
    yearEstablished: h?.yearEstablished ? String(h.yearEstablished) : '',
  };
}

/** Only who the organization is (names, type, ownership): the platform admin's part. Registrations, website and
    year established are left out, so the server keeps what the client admin entered. */
export function orgIdentityRequest(f: OrgForm): Pick<OrganizationProfileDto, 'legalName' | 'ownershipType' | 'ownershipOther'> & { name: string; type: HospitalType } {
  const { legalName, name, type, ownershipType, ownershipOther } = orgRequest(f);
  return { legalName, name, type, ownershipType, ownershipOther };
}

/** The registration part (registrations, website, year established) for the client admin's settings. */
export function orgRegistrationRequest(f: OrgForm): UpdateRegistrationsRequest {
  const { registrations, website, yearEstablished } = orgRequest(f);
  return { registrations: registrations ?? {}, website, yearEstablished };
}

/** The request fields for the form values; empty optional fields are left out (the server checks the rest). */
export function orgRequest(f: OrgForm): OrganizationProfileDto & { name: string; type: HospitalType } {
  const opt = (s: string) => s.trim() || undefined;
  return {
    legalName: f.legalName.trim(),
    name: f.name.trim(),
    type: f.type as HospitalType,
    ownershipType: f.ownershipType as OwnershipType,
    ownershipOther: f.ownershipType === 'OTHER' ? opt(f.ownershipOther) : undefined,
    registrations: Object.fromEntries(Object.entries(f.registrations).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)),
    website: opt(f.website),
    yearEstablished: f.yearEstablished.trim() === '' ? undefined : Number(f.yearEstablished),
  };
}

const grid = { display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' } as const;
const plain = { border: 0, padding: 0, margin: 0 } as const;
const legend = { fontWeight: 600, marginBottom: 6 } as const;

type Need = 'required' | 'optional';

/** A labelled control with its requirement and the server's message; the hint shows only on hover. */
function Field({ name, label, need, hint, error, children }: { name: string; label: string; need: Need; hint?: string; error: unknown; children: ReactNode }) {
  const msg = error instanceof ApiError ? error.fieldErrors?.[name] : undefined;
  const tag = need === 'required' ? <b className="req" aria-hidden="true"> *</b> : <small className="muted"> ({t('org.optional')})</small>;
  return (
    <label className="field" title={hint}>
      <span>{label}{tag}</span>
      {children}
      {msg && <small className="field-error">{msg}</small>}
    </label>
  );
}

export function OrganizationIdentityFields({ value, onChange, error, afterName, children }: {
  value: OrgForm; onChange: (f: OrgForm) => void; error: unknown;
  /** Inputs placed right after the display name (the hospital code). */
  afterName?: ReactNode;
  /** Extra inputs at the end of the section. */
  children?: ReactNode;
}) {
  const set = (k: keyof OrgForm) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  const text = (k: 'legalName' | 'name', label: MessageKey, hint: MessageKey) => (
    <Field name={k} label={t(label)} need="required" hint={t(hint)} error={error}>
      <input className="input" name={k} value={value[k]} onChange={set(k)} {...bad(error, k)} />
    </Field>
  );
  return (
    <fieldset className="field" style={plain} data-org="identity">
      <legend style={legend}>{t('org.section.identity')}</legend>
      <div style={grid}>
        {text('legalName', 'org.legalName', 'org.legalNameHint')}
        {text('name', 'org.displayName', 'org.displayNameHint')}
        {afterName}
        <Field name="type" label={t('org.type')} need="required" hint={t('org.typeHint')} error={error}>
          <select className="input" name="type" value={value.type} onChange={set('type')} {...bad(error, 'type')}>
            <option value="">{t('org.choose')}</option>
            {HOSPITAL_TYPES.map((x) => <option key={x} value={x}>{t(`hospitalType.${x}`)}</option>)}
          </select>
        </Field>
        <Field name="ownershipType" label={t('org.ownership')} need="required" hint={t('org.ownershipHint')} error={error}>
          <select className="input" name="ownershipType" value={value.ownershipType} onChange={set('ownershipType')} {...bad(error, 'ownershipType')}>
            <option value="">{t('org.choose')}</option>
            {OWNERSHIP_TYPES.map((x) => <option key={x} value={x}>{t(`ownership.${x}`)}</option>)}
          </select>
        </Field>
        {value.ownershipType === 'OTHER' && (
          <Field name="ownershipOther" label={t('org.ownershipOther')} need="required" error={error}>
            <input className="input" name="ownershipOther" value={value.ownershipOther} onChange={set('ownershipOther')} placeholder={t('org.ownershipOtherPlaceholder')} {...bad(error, 'ownershipOther')} />
          </Field>
        )}
        {children}
      </div>
    </fieldset>
  );
}

const CATEGORY_ORDER = ['LEGAL_ENTITY', 'TAX', 'HEALTHCARE_LICENSE', 'OTHER'] as const;

/** Why a field is optional here although the country requires it, e.g. "Not required for government bodies". */
function exemptNote(f: RegistrationFieldDto, ownership: OrgForm['ownershipType'], type: OrgForm['type']): string | undefined {
  if (f.requirement !== 'REQUIRED') return undefined;
  if (ownership && f.exemptOwnership?.includes(ownership)) return t('org.notRequiredFor', { what: t(`ownership.${ownership}`) });
  if (type && f.exemptTypes?.includes(type)) return t('org.notRequiredFor', { what: t(`hospitalType.${type}`) });
  return undefined;
}

export function OrganizationRegistrationFields({ value, onChange, config, error }: {
  value: OrgForm; onChange: (f: OrgForm) => void;
  /** Country written in the address. */
  country: string;
  /** Its configuration (the country's own or DEFAULT); undefined while loading. */
  config: CountryConfigDto | undefined;
  error: unknown;
}) {
  const set = (k: keyof OrgForm) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  const setReg = (k: string) => (e: { target: { value: string } }) => onChange({ ...value, registrations: { ...value.registrations, [k]: e.target.value } });
  const fields = [...(config?.registrationFields ?? [])].sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
  return (
    <fieldset className="field" style={plain} data-org="registration">
      <legend style={legend}>{t('org.section.registration')}</legend>
      <div style={grid}>
        {fields.map((f) => {
          const name = `registrations.${f.key}`;
          const v = value.registrations[f.key] ?? '';
          const why = exemptNote(f, value.ownershipType, value.type);
          const hint = [f.hint, why].filter(Boolean).join(' ');
          return (
            <Field key={f.key} name={name} label={f.label} need={fieldRequired(f, value.ownershipType, value.type) ? 'required' : 'optional'} hint={hint || undefined} error={error}>
              {f.options?.length ? (
                <select className="input" name={name} value={v} onChange={setReg(f.key)} {...bad(error, name)}>
                  <option value="">{t('org.choose')}</option>
                  {(f.options.includes(v) || !v ? f.options : [v, ...f.options]).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input className="input" name={name} value={v} onChange={setReg(f.key)} placeholder={f.example} maxLength={60} {...bad(error, name)} />
              )}
            </Field>
          );
        })}
        <Field name="website" label={t('org.website')} need="optional" hint={t('org.websiteHint')} error={error}>
          <input className="input" name="website" type="url" value={value.website} onChange={set('website')} placeholder="www.example.com" {...bad(error, 'website')} />
        </Field>
        <Field name="yearEstablished" label={t('org.yearEstablished')} need="optional" hint={t('org.yearEstablishedHint')} error={error}>
          <input className="input" name="yearEstablished" type="number" inputMode="numeric" min={1800} max={new Date().getFullYear()} value={value.yearEstablished} onChange={set('yearEstablished')} {...bad(error, 'yearEstablished')} />
        </Field>
      </div>
    </fieldset>
  );
}
