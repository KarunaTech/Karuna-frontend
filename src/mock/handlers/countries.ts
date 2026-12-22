// Mock handlers: country configurations (registration and licensing fields, address rules, time zones, contact defaults).
import { CONTACT_LANGUAGES, HOSPITAL_TYPES, OWNERSHIP_TYPES, REGISTRATION_CATEGORIES } from '../../dto';
import { DIAL_CODE } from '../../lib/contact';
import type { AddressPartUse, AddressRulesDto, CountryConfigDto, OkDto, RegistrationFieldDto, SaveCountryConfigRequest } from '../../dto';
import { canonicalTimeZone } from '../../lib/timezones';
import { DEFAULT_COUNTRY_CODE, GENERIC_ADDRESS } from '../../lib/orgRules';
import { audit } from '../audit';
import { defineHandler, fail, invalid } from '../ctx';
import type { MockCtx } from '../ctx';

const CODE = /^[A-Z]{2}$/;
const KEY = /^[a-z][a-zA-Z0-9]{1,39}$/;
const MAX_FIELDS = 12;

const text = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
const lower = (s: string) => s.toLowerCase();

/** Default first, then by name. */
function sorted(list: CountryConfigDto[]): CountryConfigDto[] {
  return [...list].sort((a, b) => (a.code === DEFAULT_COUNTRY_CODE ? 1 : b.code === DEFAULT_COUNTRY_CODE ? -1 : a.name.localeCompare(b.name)));
}

function checkField(raw: RegistrationFieldDto | undefined, at: string, keys: Set<string>, errors: Record<string, string>): RegistrationFieldDto {
  const key = text(raw?.key);
  if (!KEY.test(key)) errors[`${at}.key`] = 'Use 2 to 40 letters and digits, starting with a lower-case letter';
  else if (keys.has(key)) errors[`${at}.key`] = 'Another field already uses this key';
  keys.add(key);
  const label = text(raw?.label);
  if (!label) errors[`${at}.label`] = 'Enter a label';
  else if (label.length > 80) errors[`${at}.label`] = 'Use at most 80 characters';
  const category = raw?.category;
  if (!REGISTRATION_CATEGORIES.includes(category as never)) errors[`${at}.category`] = 'Choose a category';
  const requirement = raw?.requirement;
  if (requirement !== 'REQUIRED' && requirement !== 'OPTIONAL') errors[`${at}.requirement`] = 'Choose required or optional';
  const exemptOwnership = [...new Set(raw?.exemptOwnership ?? [])];
  if (exemptOwnership.some((o) => !OWNERSHIP_TYPES.includes(o))) errors[`${at}.exemptOwnership`] = 'Unknown ownership type';
  const exemptTypes = [...new Set(raw?.exemptTypes ?? [])];
  if (exemptTypes.some((o) => !HOSPITAL_TYPES.includes(o))) errors[`${at}.exemptTypes`] = 'Unknown organization type';
  const pattern = text(raw?.pattern);
  const example = text(raw?.example);
  if (pattern) {
    try {
      const re = new RegExp(pattern);
      if (example && !re.test(example) && !re.test(example.toUpperCase())) errors[`${at}.example`] = 'The example does not match the format';
    } catch {
      errors[`${at}.pattern`] = 'This is not a valid regular expression';
    }
  }
  const options = [...new Set((raw?.options ?? []).map(text).filter(Boolean))];
  if (options.length && pattern) errors[`${at}.pattern`] = 'A field with choices has no format';

  const field: RegistrationFieldDto = { key, label, category: category!, requirement: requirement! };
  const hint = text(raw?.hint);
  if (hint) field.hint = hint;
  if (requirement === 'REQUIRED' && exemptOwnership.length) field.exemptOwnership = exemptOwnership;
  if (requirement === 'REQUIRED' && exemptTypes.length) field.exemptTypes = exemptTypes;
  if (pattern) field.pattern = pattern;
  if (example) field.example = example;
  if (options.length) field.options = options;
  return field;
}

const USES: AddressPartUse[] = ['REQUIRED', 'OPTIONAL', 'NOT_USED'];

function checkAddressRules(raw: Partial<AddressRulesDto> | undefined, errors: Record<string, string>): AddressRulesDto {
  const use = (k: 'state' | 'district' | 'postalCode'): AddressPartUse => {
    const v = raw?.[k];
    if (!USES.includes(v as AddressPartUse)) errors[`address.${k}`] = 'Choose required, optional or not used';
    return (v as AddressPartUse) ?? 'OPTIONAL';
  };
  const label = (k: 'stateLabel' | 'districtLabel' | 'cityLabel' | 'postalCodeLabel') => {
    const v = text(raw?.[k]) || GENERIC_ADDRESS[k];
    if (v.length > 40) errors[`address.${k}`] = 'Use at most 40 characters';
    return v;
  };
  const line2 = raw?.line2 ?? 'OPTIONAL';
  if (line2 !== 'OPTIONAL' && line2 !== 'NOT_USED') errors['address.line2'] = 'Choose optional or not used';
  const rules: AddressRulesDto = {
    line2: line2 === 'NOT_USED' ? 'NOT_USED' : 'OPTIONAL',
    state: use('state'), stateLabel: label('stateLabel'), district: use('district'), districtLabel: label('districtLabel'),
    cityLabel: label('cityLabel'), postalCode: use('postalCode'), postalCodeLabel: label('postalCodeLabel'),
  };
  const pattern = text(raw?.postalCodePattern);
  const example = text(raw?.postalCodeExample).toUpperCase();
  if (rules.postalCode !== 'NOT_USED' && pattern) {
    try {
      if (example && !new RegExp(pattern).test(example)) errors['address.postalCodeExample'] = 'The example does not match the format';
      rules.postalCodePattern = pattern;
    } catch {
      errors['address.postalCodePattern'] = 'This is not a valid regular expression';
    }
  }
  if (rules.postalCode !== 'NOT_USED' && example) rules.postalCodeExample = example;
  return rules;
}

function checkTimeZones(raw: unknown, errors: Record<string, string>): string[] {
  const list = Array.isArray(raw) ? raw.map(text).filter(Boolean) : [];
  const out: string[] = [];
  for (const z of list) {
    const zone = canonicalTimeZone(z);
    if (!zone) {
      errors.timeZones = `"${z}" is not a time-zone identifier such as Asia/Kathmandu`;
      break;
    }
    if (!out.includes(zone)) out.push(zone);
  }
  if (out.length > 20) errors.timeZones = 'Use at most 20 time zones';
  return out;
}

function save(ctx: MockCtx, rawCode: string, body: SaveCountryConfigRequest | undefined): CountryConfigDto {
  const code = text(rawCode).toUpperCase();
  const isDefault = code === DEFAULT_COUNTRY_CODE;
  const errors: Record<string, string> = {};
  if (!isDefault && !CODE.test(code)) errors.code = 'Use the two-letter ISO country code, e.g. NP';
  const name = isDefault ? 'Other countries' : text(body?.name);
  const aliases = isDefault ? [] : [...new Set((body?.aliases ?? []).map(text).filter(Boolean))];
  if (!name) errors.name = 'Enter the country name';
  // Names and aliases must point at one country only.
  const taken = new Map<string, string>();
  for (const c of ctx.db.countryConfigs) {
    if (c.code === code || c.code === DEFAULT_COUNTRY_CODE) continue;
    for (const n of [c.name, ...c.aliases]) taken.set(lower(n), c.name);
  }
  if (name && taken.has(lower(name))) errors.name = `${taken.get(lower(name))} already uses this name`;
  const clash = aliases.find((a) => taken.has(lower(a)));
  if (clash) errors.aliases = `${taken.get(lower(clash))} already uses "${clash}"`;
  const dialCode = text(body?.dialCode).replace(/\s/g, '');
  if (dialCode ? !DIAL_CODE.test(dialCode) : !isDefault) errors.dialCode = 'Enter the dialing code, e.g. +977';
  const defaultLanguage = body?.defaultLanguage ?? 'en';
  if (!CONTACT_LANGUAGES.includes(defaultLanguage)) errors.defaultLanguage = 'Choose a language';
  const address = checkAddressRules(body?.address, errors);
  const timeZones = checkTimeZones(body?.timeZones, errors);
  const raw = Array.isArray(body?.registrationFields) ? body.registrationFields : [];
  if (raw.length > MAX_FIELDS) errors.registrationFields = `Use at most ${MAX_FIELDS} fields`;
  const keys = new Set<string>();
  const registrationFields = raw.slice(0, MAX_FIELDS).map((f, i) => checkField(f, `registrationFields.${i}`, keys, errors));
  if (Object.keys(errors).length) invalid(errors);

  const config: CountryConfigDto = { code, name, aliases, address, timeZones, dialCode, defaultLanguage, registrationFields, updatedAt: ctx.now().toISOString() };
  const i = ctx.db.countryConfigs.findIndex((c) => c.code === code);
  if (i >= 0) ctx.db.countryConfigs[i] = config;
  else ctx.db.countryConfigs.push(config);
  audit(ctx, i >= 0 ? 'UPDATE' : 'CREATE', 'CountryConfig', code);
  return config;
}

function remove(ctx: MockCtx, rawCode: string): OkDto {
  const code = text(rawCode).toUpperCase();
  if (code === DEFAULT_COUNTRY_CODE) invalid({ code: 'The rules for other countries cannot be removed' });
  const i = ctx.db.countryConfigs.findIndex((c) => c.code === code);
  if (i < 0) fail(404, 'NOT_FOUND', 'No such country');
  ctx.db.countryConfigs.splice(i, 1);
  audit(ctx, 'DELETE', 'CountryConfig', code);
  return { ok: true };
}

export const countryHandlers = {
  'countries.list': defineHandler((ctx) => sorted(ctx.db.countryConfigs)),
  'countries.save': defineHandler((ctx, req) => save(ctx, req.params.code, req.body as SaveCountryConfigRequest)),
  'countries.remove': defineHandler((ctx, req) => remove(ctx, req.params.code)),
};
