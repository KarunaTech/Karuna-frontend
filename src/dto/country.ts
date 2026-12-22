import type { IsoInstant } from './common';
import type { ContactLanguage, HospitalType, OwnershipType } from './hospital';

/** What a registration field is about; used to group fields and to carry partner-request values over. */
export type RegistrationCategory = 'LEGAL_ENTITY' | 'TAX' | 'HEALTHCARE_LICENSE' | 'OTHER';

/** Every registration category, in display order. */
export const REGISTRATION_CATEGORIES: readonly RegistrationCategory[] = ['LEGAL_ENTITY', 'TAX', 'HEALTHCARE_LICENSE', 'OTHER'];

/** Whether organizations in the country must fill a field in. */
export type RegistrationRequirement = 'REQUIRED' | 'OPTIONAL';

/**
 * One registration or licensing field an organization in a country fills in, e.g. Nepal's PAN or a US state facility
 * license. A `REQUIRED` field is optional for the ownership and organization types listed in `exemptOwnership` and
 * `exemptTypes` (it does not apply to them).
 */
export interface RegistrationFieldDto {
  /** Stable key, `camelCase` letters and digits, unique in the country, e.g. `panNumber`; hospitals store the value under it. */
  key: string;
  /** Label, e.g. `PAN (Permanent Account Number)`. */
  label: string;
  /** Help text under the input: who issues it, what it is. */
  hint?: string;
  category: RegistrationCategory;
  requirement: RegistrationRequirement;
  /** Ownership types the field is optional for, e.g. `GOVERNMENT` for a company registration number. */
  exemptOwnership?: OwnershipType[];
  /** Organization types the field is optional for, e.g. `PRIVATE_PRACTICE` for a facility license. */
  exemptTypes?: HospitalType[];
  /** Regular expression the whole value must match (letters compared in upper case), e.g. `^\d{9}$`. */
  pattern?: string;
  /** A valid value, shown as the placeholder and in the format message, e.g. `301456782`. */
  example?: string;
  /** When given, the value is picked from these choices. */
  options?: string[];
}

/** Whether addresses in a country use a part: required, optional, or not used at all (hidden, never stored). */
export type AddressPartUse = 'REQUIRED' | 'OPTIONAL' | 'NOT_USED';

/**
 * How addresses are written in a country: which of line 2, state, district and postal code it uses, what they are
 * called and the postal code's format. Country, line 1 and city are always shown and required.
 */
export interface AddressRulesDto {
  /** Line 2 (apartment, suite, landmark): optional or not shown; left out means `OPTIONAL`. */
  line2?: 'OPTIONAL' | 'NOT_USED';
  state: AddressPartUse;
  /** e.g. `Province`, `State`. */
  stateLabel: string;
  district: AddressPartUse;
  /** e.g. `District`, `County`. */
  districtLabel: string;
  /** e.g. `City / Municipality`. */
  cityLabel: string;
  postalCode: AddressPartUse;
  /** e.g. `ZIP code`, `PIN code`, `Postal code`. */
  postalCodeLabel: string;
  /** Regular expression for the whole postal code, e.g. `^\d{5}(-\d{4})?$`. */
  postalCodePattern?: string;
  /** e.g. `62701`. */
  postalCodeExample?: string;
}

/**
 * Registration and address rules for one country, kept by the platform admin. The `DEFAULT` entry applies to every
 * country without its own entry, so no identifier is universally mandatory unless the platform admin makes it so.
 */
export interface CountryConfigDto {
  /** ISO 3166-1 alpha-2 code, e.g. `NP`, or `DEFAULT` for every other country. */
  code: string;
  /** Country name as addresses write it, e.g. `Nepal` (`Other countries` for `DEFAULT`). */
  name: string;
  /** Other ways addresses write it, e.g. `USA`, `United States of America`; compared without case. */
  aliases: string[];
  /** How addresses are written here. */
  address: AddressRulesDto;
  /** IANA time zones of the country, most used first, e.g. `["Asia/Kathmandu"]`; the first is the default. Empty: any zone, none preselected. */
  timeZones: string[];
  /** International dialing code, e.g. `+977`; empty for `DEFAULT` (then it must be entered). */
  dialCode: string;
  /** Default communication language for contacts in this country. */
  defaultLanguage: ContactLanguage;
  /** Registration and licensing fields, in display order. */
  registrationFields: RegistrationFieldDto[];
  /** Last change. */
  updatedAt?: IsoInstant;
}

/** Creates or replaces a country's configuration (`PUT /countries/{code}`). */
export interface SaveCountryConfigRequest {
  /** Country name; ignored for `DEFAULT`. Must not clash with another country's name or aliases. */
  name: string;
  aliases?: string[];
  address: AddressRulesDto;
  /** Valid IANA identifiers. */
  timeZones: string[];
  /** `+` and 1 to 4 digits, e.g. `+977`; may be empty only for `DEFAULT`. */
  dialCode: string;
  defaultLanguage: ContactLanguage;
  /** At most 12 fields with unique keys; each `pattern` must be a valid regular expression and match its `example`. */
  registrationFields: RegistrationFieldDto[];
}
