// Mock handlers: onboarding requests of healthcare organizations that want to join (public form + platform admin review).
import { HOSPITAL_TYPES, PARTNER_PLANS, PARTNER_REQUEST_STATUSES } from '../../dto';
import type {
  AddressDto,
  ApprovePartnerRequest,
  ApprovePartnerResultDto,
  HospitalType,
  OrganizationContactRequest,
  PartnerContactDto,
  PartnerPlan,
  PartnerRequestDto,
  PartnerRequestQuery,
  PartnerSubmittedDto,
  SetPartnerStatusRequest,
  SubmitPartnerRequest,
} from '../../dto';
import { nptToday } from '../../lib/time';
import { checkContact, isBlank, isEmail } from '../address';
import { audit } from '../audit';
import { defineHandler, fail, invalid } from '../ctx';
import { defaultSubscription } from './plans';
import type { MockCtx } from '../ctx';
import { uid } from '../db';
import type { MockDb, MockPartnerRequest } from '../db';
import { queueNotification } from '../notify';
import { splitName, splitPhone } from '../../lib/contact';

/**
 * The onboarding form asks only line 1, country, state and city, all required and the same for every country;
 * anything else sent is dropped. The approver completes the rest of the address (district, postal code).
 */
function checkBasicAddress(value: AddressDto | undefined, errors: Record<string, string>): AddressDto {
  const out: AddressDto = { street: norm(value?.street), city: norm(value?.city), state: norm(value?.state), country: norm(value?.country) };
  for (const k of ['street', 'country', 'state', 'city'] as const) if (!out[k]) errors[`address.${k}`] = 'This field is required';
  return out;
}

/** An applicant's { name, phone, email } as contact fields; the designation is left for the approver. */
const splitContact = (c: PartnerContactDto, dialCode: string): OrganizationContactRequest => ({
  ...splitName(c.name), designation: '', email: c.email, ...splitPhone(c.phone, dialCode),
});
import { findCountry, prefillRegistrations } from '../../lib/orgRules';
import { createHospital } from './hospital';

const PAN = /^\d{9}$/;
/** Tax IDs outside Nepal: formats differ per country, so only a loose check. */
const TAX_ID = /^[A-Za-z0-9-]{4,20}$/;
const WEBSITE = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MESSAGE = 1000;
const MAX_COUNT = 100000;

const norm = (s: unknown) => (typeof s === 'string' ? s.trim() : '');

/** Registration numbers are compared without case and extra spaces. */
const regKey = (s: string) => s.replace(/\s+/g, ' ').trim().toUpperCase();

/** Open = still being handled or already a partner; a rejected organization may apply again. */
const isOpen = (r: MockPartnerRequest) => r.status !== 'REJECTED';

function checkPartnerContact(value: PartnerContactDto | undefined, key: string, errors: Record<string, string>): PartnerContactDto {
  return checkContact(value, key, errors);
}

/** Optional whole number in `[min, MAX_COUNT]`; adds `errors[key]` when it is not one. */
function checkCount(value: unknown, key: string, min: number, errors: Record<string, string>): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > MAX_COUNT) {
    errors[key] = min === 0 ? 'Enter a whole number, 0 or more' : `Enter a whole number, ${min} or more`;
    return undefined;
  }
  return value;
}

/** Next human-readable reference: ONB-1001, ONB-1002, ... */
function nextReference(db: MockDb): string {
  const highest = db.partnerRequests.reduce((n, r) => Math.max(n, Number(r.reference.replace(/\D/g, '')) || 0), 1000);
  return `ONB-${highest + 1}`;
}

function toDto(db: MockDb, r: MockPartnerRequest): PartnerRequestDto {
  const dto: PartnerRequestDto = { ...r };
  const reviewer = r.reviewedBy ? db.users.find((u) => u.id === r.reviewedBy)?.name : undefined;
  if (reviewer) dto.reviewedByName = reviewer;
  return dto;
}

function requestOrThrow(db: MockDb, requestId: string): MockPartnerRequest {
  const r = db.partnerRequests.find((x) => x.id === requestId);
  if (!r) fail(404, 'NOT_FOUND', 'Onboarding request not found');
  return r;
}

function notifyContact(db: MockDb, r: MockPartnerRequest, template: string): void {
  const vars: Record<string, string> = { ref: r.reference, org: r.organizationName };
  if (r.hospitalId) vars.hospitalId = r.hospitalId;
  queueNotification(db, 'SMS', r.primaryContact.phone, template, vars);
}

function submit(ctx: MockCtx, body: SubmitPartnerRequest): PartnerSubmittedDto {
  const errors: Record<string, string> = {};
  const organizationName = norm(body?.organizationName);
  if (!organizationName) errors.organizationName = 'Enter the name of your organization';
  if (!HOSPITAL_TYPES.includes(body?.type as HospitalType)) errors.type = 'Choose the type of your main facility';
  const registrationNumber = norm(body?.registrationNumber);
  if (!registrationNumber) errors.registrationNumber = 'Enter the registration or license number';
  const panNumber = norm(body?.panNumber);
  const inNepal = norm(body?.address?.country).toLowerCase() === 'nepal';
  if (panNumber && inNepal && !PAN.test(panNumber)) errors.panNumber = 'A PAN in Nepal has 9 digits';
  else if (panNumber && !inNepal && !TAX_ID.test(panNumber)) errors.panNumber = 'Enter 4 to 20 letters, digits or dashes';
  const phone = norm(body?.phone);
  if (phone && !/^[0-9+\-\s]{7,15}$/.test(phone)) errors.phone = 'Enter a valid phone number';
  const email = norm(body?.email).toLowerCase();
  if (email && !isEmail(email)) errors.email = 'Enter a valid email address';
  const website = norm(body?.website);
  if (website && !WEBSITE.test(website)) errors.website = 'Enter a web address such as www.example.com';
  const address = checkBasicAddress(body?.address, errors);
  const facilityCount = checkCount(body?.facilityCount, 'facilityCount', 1, errors);
  const bedCount = checkCount(body?.bedCount, 'bedCount', 0, errors);
  const doctorCount = checkCount(body?.doctorCount, 'doctorCount', 0, errors);
  const primaryContact = checkPartnerContact(body?.primaryContact, 'primaryContact', errors);
  const secondaryContact = isBlank(body?.secondaryContact) ? undefined : checkPartnerContact(body?.secondaryContact, 'secondaryContact', errors);
  if (body?.plan !== undefined && !PARTNER_PLANS.includes(body.plan)) errors.plan = 'Choose a plan, or "Not sure yet"';
  const preferredStartDate = norm(body?.preferredStartDate);
  if (preferredStartDate) {
    const valid = DATE.test(preferredStartDate) && !Number.isNaN(Date.parse(`${preferredStartDate}T00:00:00Z`));
    if (!valid) errors.preferredStartDate = 'Enter a valid date';
    else if (preferredStartDate < nptToday(ctx.now())) errors.preferredStartDate = 'Choose today or a later date';
  }
  const message = norm(body?.message);
  if (message.length > MAX_MESSAGE) errors.message = `Keep the message under ${MAX_MESSAGE} characters`;
  if (body?.consent !== true) errors.consent = 'Please confirm the details and that you may act for this organization';
  if (!errors.registrationNumber) {
    const dup = ctx.db.partnerRequests.find((r) => isOpen(r) && regKey(r.registrationNumber) === regKey(registrationNumber));
    if (dup) {
      errors.registrationNumber = dup.status === 'APPROVED'
        ? 'This organization is already a partner. Ask your client admin to sign in.'
        : `A request for this registration number is already being reviewed (${dup.reference})`;
    }
  }
  if (Object.keys(errors).length > 0) invalid(errors);

  const row: MockPartnerRequest = {
    id: uid('onb'),
    reference: nextReference(ctx.db),
    status: 'SUBMITTED',
    submittedAt: ctx.now().toISOString(),
    organizationName,
    type: body.type,
    registrationNumber,
    address,
    primaryContact,
    plan: body.plan ?? 'UNDECIDED',
  };
  if (panNumber) row.panNumber = panNumber;
  if (phone) row.phone = phone;
  if (email) row.email = email;
  if (website) row.website = website;
  if (facilityCount !== undefined) row.facilityCount = facilityCount;
  if (bedCount !== undefined) row.bedCount = bedCount;
  if (doctorCount !== undefined) row.doctorCount = doctorCount;
  if (secondaryContact) row.secondaryContact = secondaryContact;
  if (preferredStartDate) row.preferredStartDate = preferredStartDate;
  if (message) row.message = message;
  ctx.db.partnerRequests.push(row);
  audit(ctx, 'SUBMIT', 'PartnerRequest', row.id);
  notifyContact(ctx.db, row, 'PARTNER_RECEIVED');
  return { reference: row.reference, status: row.status, submittedAt: row.submittedAt };
}

function list(ctx: MockCtx, q: PartnerRequestQuery | undefined): PartnerRequestDto[] {
  if (q?.status && !PARTNER_REQUEST_STATUSES.includes(q.status)) invalid({ status: 'Unknown status' });
  return ctx.db.partnerRequests
    .filter((r) => !q?.status || r.status === q.status)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
    .map((r) => toDto(ctx.db, r));
}

function setStatus(ctx: MockCtx, requestId: string, body: SetPartnerStatusRequest): PartnerRequestDto {
  const r = requestOrThrow(ctx.db, requestId);
  const note = norm(body?.note);
  if (body?.status === 'IN_REVIEW') {
    if (r.status !== 'SUBMITTED') invalid({ status: 'Only a new request can be moved to review' });
  } else if (body?.status === 'REJECTED') {
    if (r.status !== 'SUBMITTED' && r.status !== 'IN_REVIEW') invalid({ status: 'This request is already closed' });
    if (!note) invalid({ note: 'Give the reason for rejecting' });
  } else {
    invalid({ status: 'Choose IN_REVIEW or REJECTED' });
  }
  r.status = body.status;
  r.reviewedAt = ctx.now().toISOString();
  r.reviewedBy = ctx.session!.user.id;
  if (note) r.reviewNote = note;
  else delete r.reviewNote;
  audit(ctx, body.status === 'REJECTED' ? 'REJECT' : 'REVIEW', 'PartnerRequest', r.id);
  if (body.status === 'REJECTED') notifyContact(ctx.db, r, 'PARTNER_REJECTED');
  return toDto(ctx.db, r);
}

function approve(ctx: MockCtx, requestId: string, body: ApprovePartnerRequest): ApprovePartnerResultDto {
  const r = requestOrThrow(ctx.db, requestId);
  if (r.status !== 'SUBMITTED' && r.status !== 'IN_REVIEW') invalid({ status: 'This request is already closed' });
  const dialCode = findCountry(ctx.db.countryConfigs, r.address.country).dialCode;
  // The request's details, plus the organization profile the platform admin completed while approving.
  const created = createHospital(ctx, {
    code: body?.code,
    name: body?.name?.trim() || r.organizationName,
    type: body?.type ?? r.type,
    legalName: body?.legalName ?? r.organizationName,
    ownershipType: body?.ownershipType,
    ownershipOther: body?.ownershipOther,
    // Left out, the request's license number and tax id fill the country's first fields of those kinds.
    registrations: body?.registrations ?? prefillRegistrations(findCountry(ctx.db.countryConfigs, r.address.country), {
      HEALTHCARE_LICENSE: r.registrationNumber, TAX: r.panNumber,
    }),
    website: body?.website ?? r.website,
    yearEstablished: body?.yearEstablished,
    // The approver completes the address (district, postal code, line 2) where the country asks for them.
    address: body?.address ?? r.address,
    phone: body?.phone ?? r.phone ?? '',
    businessEmail: body?.businessEmail ?? r.email,
    timeZone: body?.timeZone ?? findCountry(ctx.db.countryConfigs, r.address.country).timeZones[0] ?? '',
    // The applicant's contacts split into the contact fields; the designations have to come from the approver.
    primaryContact: body?.primaryContact ?? splitContact(r.primaryContact, dialCode),
    secondaryContact: body?.secondaryContact === null ? undefined : body?.secondaryContact ?? (r.secondaryContact && splitContact(r.secondaryContact, dialCode)),
    subscription: (body?.subscription ?? defaultSubscription(ctx.db, r.plan))!,
    adminName: body?.adminName,
    adminEmail: body?.adminEmail,
  });
  r.status = 'APPROVED';
  r.hospitalId = created.hospital.id;
  r.reviewedAt = ctx.now().toISOString();
  r.reviewedBy = ctx.session!.user.id;
  const note = norm(body?.note);
  if (note) r.reviewNote = note;
  else delete r.reviewNote;
  audit(ctx, 'APPROVE', 'PartnerRequest', r.id, undefined, { hospitalId: created.hospital.id });
  notifyContact(ctx.db, r, 'PARTNER_APPROVED');
  return { ...created, request: toDto(ctx.db, r) };
}

export const partnerHandlers = {
  'partners.submit': defineHandler((ctx, req) => submit(ctx, req.body as SubmitPartnerRequest)),
  'partners.list': defineHandler((ctx, req) => list(ctx, req.query as PartnerRequestQuery | undefined)),
  'partners.get': defineHandler((ctx, req) => toDto(ctx.db, requestOrThrow(ctx.db, req.params.requestId))),
  'partners.setStatus': defineHandler((ctx, req) => setStatus(ctx, req.params.requestId, req.body as SetPartnerStatusRequest)),
  'partners.approve': defineHandler((ctx, req) => approve(ctx, req.params.requestId, req.body as ApprovePartnerRequest)),
};
