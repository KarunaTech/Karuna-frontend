// Country-configurable registration rules. The configurations themselves are data (`countries.list`), kept by the
// platform admin; these helpers read them the same way in the forms (to show the fields and mark them required) and
// in the mock API (to validate). A country without its own configuration uses the `DEFAULT` one.
import type { AddressRulesDto, CountryConfigDto, HospitalType, OwnershipType, RegistrationFieldDto } from '@/dto';

export const DEFAULT_COUNTRY_CODE = 'DEFAULT';

/** Addresses of a country without its own rules: state, district and postal code optional. */
export const GENERIC_ADDRESS: AddressRulesDto = {
  state: 'OPTIONAL', stateLabel: 'State / province', district: 'OPTIONAL', districtLabel: 'District', cityLabel: 'City / municipality',
  postalCode: 'OPTIONAL', postalCodeLabel: 'Postal code',
};

/** Used when no configuration is stored at all: nothing required. */
export const FALLBACK_COUNTRY: CountryConfigDto = {
  code: DEFAULT_COUNTRY_CODE,
  name: 'Other countries',
  aliases: [],
  address: GENERIC_ADDRESS,
  timeZones: [],
  dialCode: '',
  defaultLanguage: 'en',
  registrationFields: [],
};

const clean = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** The configuration for an address country: the country's own, else `DEFAULT`. */
export function findCountry(configs: readonly CountryConfigDto[] | undefined, country: string | undefined): CountryConfigDto {
  const name = clean(country);
  const own = name ? configs?.find((c) => c.code !== DEFAULT_COUNTRY_CODE && (clean(c.name) === name || c.aliases.some((a) => clean(a) === name))) : undefined;
  return own ?? configs?.find((c) => c.code === DEFAULT_COUNTRY_CODE) ?? FALLBACK_COUNTRY;
}

/** How addresses are written in this country; the generic rules while the configurations are loading. */
export function addressRules(configs: readonly CountryConfigDto[] | undefined, country: string | undefined): AddressRulesDto {
  return configs ? findCountry(configs, country).address : GENERIC_ADDRESS;
}

/** A message when a postal code does not have the country's format. */
export function checkPostalCode(rules: AddressRulesDto, value: string): string | undefined {
  if (!rules.postalCodePattern) return /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(value) ? undefined : 'Enter a valid postal code';
  try {
    if (new RegExp(rules.postalCodePattern).test(value)) return undefined;
  } catch {
    return undefined;
  }
  return rules.postalCodeExample ? `A ${rules.postalCodeLabel} looks like ${rules.postalCodeExample}` : `Enter a valid ${rules.postalCodeLabel}`;
}

/** Whether a field must be filled in by an organization of this ownership and type. Unchosen values exempt nothing. */
export function fieldRequired(field: RegistrationFieldDto, ownership: OwnershipType | '' | undefined, type: HospitalType | '' | undefined): boolean {
  if (field.requirement !== 'REQUIRED') return false;
  if (ownership && field.exemptOwnership?.includes(ownership)) return false;
  if (type && field.exemptTypes?.includes(type)) return false;
  return true;
}

/** Normalizes a value as stored: trimmed, single spaces; tax ids in upper case. */
export function normalizeValue(field: RegistrationFieldDto, value: unknown): string {
  const v = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return field.category === 'TAX' ? v.toUpperCase() : v;
}

/** A message when a filled-in value has the wrong format or is not one of the choices. */
export function checkValue(field: RegistrationFieldDto, value: string): string | undefined {
  if (field.options?.length) return field.options.includes(value) ? undefined : 'Choose one of the listed options';
  if (!field.pattern) return value.length > 60 ? 'Use at most 60 characters' : undefined;
  let re: RegExp;
  try {
    re = new RegExp(field.pattern);
  } catch {
    return undefined;
  }
  if (re.test(value) || re.test(value.toUpperCase())) return undefined;
  return field.example ? `This does not look right; it should look like ${field.example}` : 'This does not look right';
}

/**
 * Checks registration values against a country's fields. Returns the values to store (only the country's keys,
 * empty ones left out) and adds errors keyed `registrations.<key>`.
 */
export function checkRegistrations(
  config: CountryConfigDto,
  ownership: OwnershipType | '' | undefined,
  type: HospitalType | '' | undefined,
  values: Record<string, unknown> | undefined,
  errors: Record<string, string>,
  /** False: only check the format of what was given (the platform admin's form; the client admin completes them). */
  enforceRequired = true,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of config.registrationFields) {
    const v = normalizeValue(f, values?.[f.key]);
    if (!v) {
      if (enforceRequired && fieldRequired(f, ownership, type)) errors[`registrations.${f.key}`] = `Enter the ${f.label.replace(/\s*\(.*\)$/, '')}`;
      continue;
    }
    const wrong = checkValue(f, v);
    if (wrong) errors[`registrations.${f.key}`] = wrong;
    out[f.key] = v;
  }
  return out;
}

/** Fills the first field of a category with a known value (e.g. a partner request's license number and tax id). */
export function prefillRegistrations(config: CountryConfigDto, known: Partial<Record<'LEGAL_ENTITY' | 'TAX' | 'HEALTHCARE_LICENSE', string | undefined>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [category, value] of Object.entries(known)) {
    const field = config.registrationFields.find((f) => f.category === category && !f.options?.length);
    if (field && value?.trim()) out[field.key] = normalizeValue(field, value);
  }
  return out;
}
