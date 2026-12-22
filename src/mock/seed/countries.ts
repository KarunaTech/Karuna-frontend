// Starting country configurations. The platform admin changes them under Platform → Countries; these are only the
// first values. Every country without its own entry uses DEFAULT, where nothing is required and state, district
// and postal code are optional.
import type { CountryConfigDto } from '../../dto';
import { GENERIC_ADDRESS } from '../../lib/orgRules';

export function buildCountryConfigs(now: Date): CountryConfigDto[] {
  const updatedAt = now.toISOString();
  return [
    {
      code: 'NP',
      name: 'Nepal',
      aliases: ['Federal Democratic Republic of Nepal'],
      address: {
        state: 'REQUIRED', stateLabel: 'Province', district: 'REQUIRED', districtLabel: 'District', cityLabel: 'Municipality / rural municipality',
        postalCode: 'OPTIONAL', postalCodeLabel: 'Postal code', postalCodePattern: '^\\d{5}$', postalCodeExample: '44600',
      },
      timeZones: ['Asia/Kathmandu'],
      dialCode: '+977',
      defaultLanguage: 'ne',
      registrationFields: [
        {
          key: 'companyRegistration', label: 'Company / organization registration number', category: 'LEGAL_ENTITY', requirement: 'REQUIRED',
          hint: 'Office of the Company Registrar for companies; District Administration Office or Social Welfare Council for trusts and NGOs.',
          exemptOwnership: ['GOVERNMENT', 'INDIVIDUAL'], example: '48215/064/065',
        },
        {
          key: 'panNumber', label: 'PAN (Permanent Account Number)', category: 'TAX', requirement: 'REQUIRED',
          hint: 'Issued by the Inland Revenue Department.', exemptOwnership: ['GOVERNMENT'], pattern: '^\\d{9}$', example: '301456782',
        },
        {
          key: 'healthInstitutionLicense', label: 'Health institution license number', category: 'HEALTHCARE_LICENSE', requirement: 'REQUIRED',
          hint: 'License to establish and operate the health institution.', example: 'DOHS-HOS-2065-0112',
        },
        {
          key: 'licensingAuthority', label: 'Licensing authority', category: 'HEALTHCARE_LICENSE', requirement: 'REQUIRED',
          hint: 'The level of government that issued the license.',
          options: ['Ministry of Health and Population (federal)', 'Provincial Ministry of Health', 'Local level (municipality)'],
        },
      ],
      updatedAt,
    },
    {
      code: 'US',
      name: 'United States',
      aliases: ['United States of America', 'USA', 'US', 'U.S.', 'U.S.A.'],
      address: {
        state: 'REQUIRED', stateLabel: 'State', district: 'OPTIONAL', districtLabel: 'County', cityLabel: 'City',
        postalCode: 'REQUIRED', postalCodeLabel: 'ZIP code', postalCodePattern: '^\\d{5}(-\\d{4})?$', postalCodeExample: '62701',
      },
      timeZones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'],
      dialCode: '+1',
      defaultLanguage: 'en',
      registrationFields: [
        {
          key: 'stateEntityId', label: 'State business entity ID', category: 'LEGAL_ENTITY', requirement: 'REQUIRED',
          hint: 'Filing number from the Secretary of State where the legal entity is registered.', exemptOwnership: ['GOVERNMENT', 'INDIVIDUAL'],
        },
        {
          key: 'stateOfFormation', label: 'State of formation', category: 'LEGAL_ENTITY', requirement: 'OPTIONAL',
          hint: 'State where the legal entity was formed, if different from the address.',
        },
        {
          key: 'ein', label: 'Employer Identification Number (EIN)', category: 'TAX', requirement: 'REQUIRED',
          hint: 'Federal tax ID issued by the IRS.', exemptOwnership: ['INDIVIDUAL'], pattern: '^\\d{2}-?\\d{7}$', example: '12-3456789',
        },
        {
          key: 'stateFacilityLicense', label: 'State health facility license number', category: 'HEALTHCARE_LICENSE', requirement: 'REQUIRED',
          hint: 'Issued by the state department of health where the state licenses this type of facility.', exemptTypes: ['PRIVATE_PRACTICE'],
        },
        {
          key: 'organizationNpi', label: 'Organization NPI (Type 2)', category: 'HEALTHCARE_LICENSE', requirement: 'OPTIONAL',
          hint: 'National Provider Identifier of the organization, from NPPES.', pattern: '^\\d{10}$', example: '1234567893',
        },
      ],
      updatedAt,
    },
    {
      code: 'IN',
      name: 'India',
      aliases: ['Bharat'],
      address: {
        state: 'REQUIRED', stateLabel: 'State / union territory', district: 'REQUIRED', districtLabel: 'District', cityLabel: 'City / town',
        postalCode: 'REQUIRED', postalCodeLabel: 'PIN code', postalCodePattern: '^[1-9]\\d{5}$', postalCodeExample: '110001',
      },
      timeZones: ['Asia/Kolkata'],
      dialCode: '+91',
      defaultLanguage: 'en',
      registrationFields: [
        {
          key: 'cin', label: 'CIN or trust / society registration number', category: 'LEGAL_ENTITY', requirement: 'REQUIRED',
          hint: 'Corporate Identity Number from the Registrar of Companies, or the trust or society registration.', exemptOwnership: ['GOVERNMENT', 'INDIVIDUAL'],
        },
        {
          key: 'pan', label: 'PAN (Permanent Account Number)', category: 'TAX', requirement: 'REQUIRED',
          hint: 'Issued by the Income Tax Department.', exemptOwnership: ['GOVERNMENT'], pattern: '^[A-Z]{5}\\d{4}[A-Z]$', example: 'ABCDE1234F',
        },
        {
          key: 'gstin', label: 'GSTIN', category: 'TAX', requirement: 'OPTIONAL',
          hint: 'Goods and Services Tax registration, if registered.', pattern: '^\\d{2}[A-Z]{5}\\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$', example: '27ABCDE1234F1Z5',
        },
        {
          key: 'clinicalEstablishment', label: 'Clinical establishment registration number', category: 'HEALTHCARE_LICENSE', requirement: 'REQUIRED',
          hint: "Under the Clinical Establishments Act or the state's own act.",
        },
      ],
      updatedAt,
    },
    {
      code: 'DEFAULT',
      name: 'Other countries',
      aliases: [],
      address: { ...GENERIC_ADDRESS },
      timeZones: [],
      dialCode: '',
      defaultLanguage: 'en',
      registrationFields: [
        { key: 'registrationNumber', label: 'Organization registration number', category: 'LEGAL_ENTITY', requirement: 'OPTIONAL', hint: 'Company or legal entity registration identifier.' },
        { key: 'taxId', label: 'Tax identification number', category: 'TAX', requirement: 'OPTIONAL', hint: 'Country-specific tax identifier, where applicable.' },
        { key: 'licenseNumber', label: 'Healthcare facility license number', category: 'HEALTHCARE_LICENSE', requirement: 'OPTIONAL', hint: 'License or registration issued by the applicable healthcare authority.' },
      ],
      updatedAt,
    },
  ];
}
