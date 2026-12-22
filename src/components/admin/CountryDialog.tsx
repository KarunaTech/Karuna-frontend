/* Platform admin: add or edit one country's registration rules: its name and other names, whether addresses need a
   state, and the registration and licensing fields organizations there fill in (label, kind, required or optional,
   the ownership and organization types it does not apply to, format, example or a fixed list of choices).
   `DEFAULT` (other countries) has no name of its own and cannot be removed. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ApiError, api } from '@/api';
import type { AddressRulesDto } from '@/dto';
import {
  CONTACT_LANGUAGES, HOSPITAL_TYPES, OWNERSHIP_TYPES, REGISTRATION_CATEGORIES,
  type ContactLanguage, type CountryConfigDto, type HospitalType, type OwnershipType, type RegistrationCategory, type RegistrationFieldDto, type RegistrationRequirement,
} from '@/dto';
import { t } from '@/i18n';
import { COUNTRIES_KEY } from '@/lib/countries';
import { DEFAULT_COUNTRY_CODE, GENERIC_ADDRESS } from '@/lib/orgRules';
import ErrorText from '../ErrorText';
import { Modal } from '../Modal';
import { useToast } from '../Toast';
import { bad } from './form';

interface FieldForm {
  /** React key. */
  id: number;
  /** Keys of saved fields are fixed: hospitals store their values under them. */
  locked: boolean;
  /** The key follows the label until it is edited. */
  keyEdited: boolean;
  key: string;
  label: string;
  /** Kept from saved fields (shown as a tooltip); not edited here. */
  hint: string;
  /** Typed in (with an optional format) or picked from a list of choices. */
  kind: 'INPUT' | 'DROPDOWN';
  category: RegistrationCategory;
  requirement: RegistrationRequirement;
  exemptOwnership: OwnershipType[];
  exemptTypes: HospitalType[];
  pattern: string;
  example: string;
  /** One choice per line. */
  options: string;
}

let nextId = 1;

function fieldForm(f: RegistrationFieldDto): FieldForm {
  return {
    id: nextId++, locked: true, keyEdited: true, key: f.key, label: f.label, hint: f.hint ?? '', kind: f.options?.length ? 'DROPDOWN' : 'INPUT', category: f.category, requirement: f.requirement,
    exemptOwnership: f.exemptOwnership ?? [], exemptTypes: f.exemptTypes ?? [], pattern: f.pattern ?? '', example: f.example ?? '', options: (f.options ?? []).join('\n'),
  };
}

const blankField = (): FieldForm => ({
  id: nextId++, locked: false, keyEdited: false, key: '', label: '', hint: '', kind: 'INPUT', category: 'LEGAL_ENTITY', requirement: 'OPTIONAL',
  exemptOwnership: [], exemptTypes: [], pattern: '', example: '', options: '',
});

/** `State health facility license` → `stateHealthFacilityLicense`. */
function keyFromLabel(label: string): string {
  const words = label.normalize('NFKD').replace(/[^A-Za-z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const key = words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join('').slice(0, 40);
  return /^[a-z]/.test(key) ? key : key ? `f${key}` : '';
}

function toDto(f: FieldForm): RegistrationFieldDto {
  const options = f.kind === 'DROPDOWN' ? f.options.split('\n').map((o) => o.trim()).filter(Boolean) : [];
  const out: RegistrationFieldDto = { key: f.key.trim(), label: f.label.trim(), category: f.category, requirement: f.requirement };
  if (f.hint.trim()) out.hint = f.hint.trim();
  if (f.requirement === 'REQUIRED' && f.exemptOwnership.length) out.exemptOwnership = f.exemptOwnership;
  if (f.requirement === 'REQUIRED' && f.exemptTypes.length) out.exemptTypes = f.exemptTypes;
  if (options.length) out.options = options;
  else {
    if (f.pattern.trim()) out.pattern = f.pattern.trim();
    if (f.example.trim()) out.example = f.example.trim();
  }
  return out;
}

/** The address fields a country can show, in form order; country, line 1 and city are always shown. */
const ADDRESS_PICKS = ['country', 'line1', 'line2', 'city', 'state', 'district', 'postalCode'] as const;

const fieldMsg = (error: unknown, key: string) => (error instanceof ApiError ? error.fieldErrors?.[key] : undefined);

/** A labelled control. Its hint shows on hover; examples go inside the input as its placeholder. */
function Labeled({ label, name, error, hint, children, wide }: { label: string; name: string; error: unknown; hint?: string; children: ReactNode; wide?: boolean }) {
  const msg = fieldMsg(error, name);
  return (
    <label className={`field${wide ? ' cf-wide' : ''}`} title={hint}>
      <span>{label}</span>
      {children}
      {msg && <small className="field-error">{msg}</small>}
    </label>
  );
}

export default function CountryDialog({ country, onClose }: { country?: CountryConfigDto; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const isDefault = country?.code === DEFAULT_COUNTRY_CODE;
  const [code, setCode] = useState(country?.code ?? '');
  const [name, setName] = useState(country?.name ?? '');
  const [aliases, setAliases] = useState((country?.aliases ?? []).join(', '));
  const [address, setAddress] = useState<AddressRulesDto>(country?.address ?? GENERIC_ADDRESS);
  const [dialCode, setDialCode] = useState(country?.dialCode ?? '');
  const [defaultLanguage, setDefaultLanguage] = useState<ContactLanguage>(country?.defaultLanguage ?? 'en');
  const [fields, setFields] = useState<FieldForm[]>(() => (country?.registrationFields ?? []).map(fieldForm));
  const [confirmRemove, setConfirmRemove] = useState(false);

  const done = (message: string) => {
    queryClient.invalidateQueries({ queryKey: COUNTRIES_KEY });
    toast(message, 'success');
    onClose();
  };
  const save = useMutation({
    mutationFn: () => api.countries.save({ code: (country?.code ?? code).trim().toUpperCase() }, {
      name: name.trim(),
      aliases: aliases.split(',').map((a) => a.trim()).filter(Boolean),
      address,
      // Not edited here: a saved country keeps its time zones; a new one has none, so hospitals pick from all.
      timeZones: country?.timeZones ?? [],
      dialCode: dialCode.trim(),
      defaultLanguage,
      registrationFields: fields.map(toDto),
    }),
    onSuccess: (c) => done(t('countries.saved', { name: c.name })),
  });
  const remove = useMutation({
    mutationFn: () => api.countries.remove({ code: country!.code }),
    onSuccess: () => done(t('countries.removed', { name: country!.name })),
  });

  const update = (id: number, patch: Partial<FieldForm>) => setFields((list) => list.map((f) => {
    if (f.id !== id) return f;
    const next = { ...f, ...patch };
    if (patch.label !== undefined && !f.locked && !f.keyEdited) next.key = keyFromLabel(patch.label);
    return next;
  }));
  const move = (i: number, by: number) => setFields((list) => {
    const out = [...list];
    const [f] = out.splice(i, 1);
    out.splice(i + by, 0, f);
    return out;
  });
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  // A dropdown needs at least one choice; checked here because the server treats a field without choices as typed.
  const [noChoices, setNoChoices] = useState<number[]>([]);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const empty = fields.filter((f) => f.kind === 'DROPDOWN' && !f.options.trim()).map((f) => f.id);
    setNoChoices(empty);
    if (!empty.length) save.mutate();
  };
  const err = save.error;

  return (
    <Modal title={country ? t('countries.editTitle', { name: country.name }) : t('countries.newTitle')} wide>
      <form id="country-form" onSubmit={onSubmit} noValidate style={{ display: 'grid', gap: 16 }}>
        {isDefault ? (
          <p className="muted" style={{ margin: 0 }}>{t('countries.defaultText')}</p>
        ) : (
          <div className="cf-grid">
            <Labeled label={t('countries.f.code')} name="code" error={err} hint={t('countries.f.codeHint')}>
              <input className="input" name="code" value={code} maxLength={2} disabled={!!country} placeholder={t('countries.ph.code')} onChange={(e) => setCode(e.target.value.toUpperCase())} {...bad(err, 'code')} />
            </Labeled>
            <Labeled label={t('countries.f.name')} name="name" error={err}>
              <input className="input" name="name" value={name} placeholder={t('countries.ph.name')} onChange={(e) => setName(e.target.value)} {...bad(err, 'name')} />
            </Labeled>
            <Labeled label={t('countries.f.aliases')} name="aliases" error={err} hint={t('countries.f.aliasesHint')} wide>
              <input className="input" name="aliases" value={aliases} placeholder={t('countries.ph.aliases')} onChange={(e) => setAliases(e.target.value)} {...bad(err, 'aliases')} />
            </Labeled>
          </div>
        )}
        <div className="cf-grid">
          <Labeled label={t('countries.f.dialCode')} name="dialCode" error={err} hint={isDefault ? t('countries.f.dialCodeDefaultHint') : t('countries.f.dialCodeHint')}>
            <input className="input" name="dialCode" value={dialCode} placeholder={t(isDefault ? 'countries.ph.leaveEmpty' : 'countries.ph.dialCode')} onChange={(e) => setDialCode(e.target.value)} {...bad(err, 'dialCode')} />
          </Labeled>
          <Labeled label={t('countries.f.language')} name="defaultLanguage" error={err} hint={t('countries.f.languageHint')}>
            <select className="input" name="defaultLanguage" value={defaultLanguage} onChange={(e) => setDefaultLanguage(e.target.value as ContactLanguage)}>
              {CONTACT_LANGUAGES.map((l) => <option key={l} value={l}>{t(`language.${l}`)}</option>)}
            </select>
          </Labeled>
        </div>

        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 10 }} data-address-rules>
          <legend style={{ fontWeight: 600, marginBottom: 4 }} title={t('countries.f.addressHint')}>{t('countries.f.address')}</legend>
          <div className="cf-picks">
            {ADDRESS_PICKS.map((part) => {
              const always = part === 'country' || part === 'line1' || part === 'city';
              const on = always || (part === 'line2' ? address.line2 !== 'NOT_USED' : address[part] !== 'NOT_USED');
              const toggle = () => setAddress((a) => (part === 'line2'
                ? { ...a, line2: on ? 'NOT_USED' : 'OPTIONAL' }
                : { ...a, [part]: on ? 'NOT_USED' : 'REQUIRED' }));
              const labelKey = part === 'city' ? 'cityLabel' : part === 'state' || part === 'district' || part === 'postalCode' ? (`${part}Label` as const) : null;
              const required = always || ((part === 'state' || part === 'district' || part === 'postalCode') && address[part] === 'REQUIRED');
              return (
                <div key={part} className={`cf-pick${on ? ' is-on' : ''}${always ? ' is-fixed' : ''}`} data-part={part}>
                  <label className="cf-pick-head">
                    <input type="checkbox" name={`address.use.${part}`} checked={on} disabled={always} onChange={toggle} />
                    <span>
                      <b>{t(`countries.pick.${part}`)}{required && <span className="req" aria-hidden="true"> *</span>}</b>
                      <small className="muted">{t(always ? 'countries.pick.always' : `countries.pick.${part}Note`)}</small>
                    </span>
                  </label>
                  {on && (part === 'state' || part === 'district' || part === 'postalCode') && (
                    <label className="cf-pick-req">
                      <input type="checkbox" name={`address.${part}`} checked={address[part] === 'REQUIRED'}
                        onChange={(e) => setAddress((a) => ({ ...a, [part]: e.target.checked ? 'REQUIRED' : 'OPTIONAL' }))} />
                      {t('countries.pick.required')}
                    </label>
                  )}
                  {on && labelKey && (
                    <Labeled label={t('countries.f.partLabel')} name={`address.${labelKey}`} error={err}>
                      <input className="input" name={`address.${labelKey}`} value={address[labelKey]} placeholder={t(`countries.ph.${part as 'state' | 'district' | 'postalCode' | 'city'}`)}
                        onChange={(e) => setAddress((a) => ({ ...a, [labelKey]: e.target.value }))} {...bad(err, `address.${labelKey}`)} />
                    </Labeled>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 12 }}>
          <legend style={{ fontWeight: 600, marginBottom: 4 }} title={t('countries.f.fieldsHint')}>{t('countries.f.fields')}</legend>
          {fields.length === 0 && <p className="muted" style={{ margin: 0 }}>{t('countries.noFields')}</p>}
          {fields.map((f, i) => {
            const at = `registrationFields.${i}`;
            return (
              <div key={f.id} className="country-field" data-field={f.key || i}>
                <div className="cf-head">
                  <b>{f.label.trim() || t('countries.f.untitled')}</b>
                  <span className="cf-tools">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('countries.moveUp')}>↑</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => move(i, 1)} disabled={i === fields.length - 1} aria-label={t('countries.moveDown')}>↓</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFields((l) => l.filter((x) => x.id !== f.id))}>{t('countries.removeField')}</button>
                  </span>
                </div>
                <div className="cf-grid">
                  <Labeled label={t('countries.f.label')} name={`${at}.label`} error={err} wide>
                    <input className="input" name={`${at}.label`} value={f.label} placeholder={t('countries.ph.label')} onChange={(e) => update(f.id, { label: e.target.value })} {...bad(err, `${at}.label`)} />
                  </Labeled>
                  <Labeled label={t('countries.f.category')} name={`${at}.category`} error={err}>
                    <select className="input" name={`${at}.category`} value={f.category} onChange={(e) => update(f.id, { category: e.target.value as RegistrationCategory })}>
                      {REGISTRATION_CATEGORIES.map((c) => <option key={c} value={c}>{t(`registrationCategory.${c}`)}</option>)}
                    </select>
                  </Labeled>
                  <Labeled label={t('countries.f.requirement')} name={`${at}.requirement`} error={err}>
                    <select className="input" name={`${at}.requirement`} value={f.requirement} onChange={(e) => update(f.id, { requirement: e.target.value as RegistrationRequirement })}>
                      <option value="REQUIRED">{t('countries.required')}</option>
                      <option value="OPTIONAL">{t('countries.optional')}</option>
                    </select>
                  </Labeled>
                  <Labeled label={t('countries.f.key')} name={`${at}.key`} error={err} hint={f.locked ? t('countries.f.keyLocked') : t('countries.f.keyHint')}>
                    <input className="input" name={`${at}.key`} value={f.key} disabled={f.locked} placeholder={t('countries.ph.key')} onChange={(e) => update(f.id, { key: e.target.value, keyEdited: true })} {...bad(err, `${at}.key`)} />
                  </Labeled>
                  <div className="field cf-wide">
                    <span>{t('countries.f.kind')}</span>
                    <div className="cf-kind" role="radiogroup" aria-label={t('countries.f.kind')}>
                      {(['INPUT', 'DROPDOWN'] as const).map((k) => (
                        <label key={k} className={`cf-kind-opt${f.kind === k ? ' is-on' : ''}`}>
                          <input type="radio" name={`${at}.kind`} value={k} checked={f.kind === k} onChange={() => update(f.id, { kind: k })} />
                          <b>{t(`countries.kind.${k}`)}</b>
                          <small className="muted">{t(`countries.kind.${k}Note`)}</small>
                        </label>
                      ))}
                    </div>
                  </div>
                  {f.kind === 'INPUT' ? (
                    <>
                      <Labeled label={t('countries.f.pattern')} name={`${at}.pattern`} error={err} hint={t('countries.f.patternHint')}>
                        <input className="input mono" name={`${at}.pattern`} value={f.pattern} placeholder={t('countries.ph.pattern')} onChange={(e) => update(f.id, { pattern: e.target.value })} {...bad(err, `${at}.pattern`)} />
                      </Labeled>
                      <Labeled label={t('countries.f.example')} name={`${at}.example`} error={err}>
                        <input className="input" name={`${at}.example`} value={f.example} placeholder={t('countries.ph.example')} onChange={(e) => update(f.id, { example: e.target.value })} {...bad(err, `${at}.example`)} />
                      </Labeled>
                    </>
                  ) : (
                    <label className="field cf-wide">
                      <span>{t('countries.f.options')}<b className="req" aria-hidden="true"> *</b></span>
                      <textarea className="input" name={`${at}.options`} rows={4} value={f.options} placeholder={t('countries.ph.options')}
                        onChange={(e) => update(f.id, { options: e.target.value })} aria-invalid={noChoices.includes(f.id) || undefined} />
                      {noChoices.includes(f.id) && <small className="field-error">{t('countries.f.optionsNeeded')}</small>}
                    </label>
                  )}
                </div>
                {f.requirement === 'REQUIRED' && (
                  <div className="cf-exempt">
                    <span className="field-hint">{t('countries.f.exemptOwnership')}</span>
                    <div className="chips">
                      {OWNERSHIP_TYPES.map((o) => (
                        <label key={o} className={`chip${f.exemptOwnership.includes(o) ? ' active' : ''}`}>
                          <input type="checkbox" checked={f.exemptOwnership.includes(o)} onChange={() => update(f.id, { exemptOwnership: toggle(f.exemptOwnership, o) })} /> {t(`ownership.${o}`)}
                        </label>
                      ))}
                    </div>
                    <span className="field-hint">{t('countries.f.exemptTypes')}</span>
                    <div className="chips">
                      {HOSPITAL_TYPES.map((x) => (
                        <label key={x} className={`chip${f.exemptTypes.includes(x) ? ' active' : ''}`}>
                          <input type="checkbox" checked={f.exemptTypes.includes(x)} onChange={() => update(f.id, { exemptTypes: toggle(f.exemptTypes, x) })} /> {t(`hospitalType.${x}`)}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {fieldMsg(err, 'registrationFields') && <small className="field-error">{fieldMsg(err, 'registrationFields')}</small>}
          <button type="button" className="btn btn-ghost" id="add-field" style={{ justifySelf: 'start' }} onClick={() => setFields((l) => [...l, blankField()])} disabled={fields.length >= 12}>
            + {t('countries.addField')}
          </button>
        </fieldset>

        <ErrorText error={save.error ?? remove.error} />
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          {country && !isDefault && (confirmRemove ? (
            <>
              <span className="muted small" style={{ marginRight: 'auto' }}>{t('countries.removeConfirm', { name: country.name })}</span>
              <button type="button" className="btn btn-danger" id="country-remove-yes" onClick={() => remove.mutate()} disabled={remove.isPending}>{t('countries.remove')}</button>
            </>
          ) : (
            <button type="button" className="btn btn-ghost" id="country-remove" style={{ marginRight: 'auto' }} onClick={() => setConfirmRemove(true)}>{t('countries.remove')}</button>
          ))}
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="btn btn-primary" id="country-save" disabled={save.isPending}>{t('common.save')}</button>
        </div>
      </form>
    </Modal>
  );
}
