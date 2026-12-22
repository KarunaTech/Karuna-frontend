// Mock handlers: hospital setup (platform admin), departments, desks and staff (client admin), desk links (department head).
import { CONTACT_LANGUAGES, HOSPITAL_TYPES, OWNERSHIP_TYPES } from '../../dto';
import type { ChooseSubscriptionRequest, UpdateRegistrationsRequest, ConfirmPasswordRequest,
  ContactChannel,
  ContactRole,
  ContactCodeSentDto,
  ContactLanguage,
  CountryConfigDto,
  OrganizationContactDto,
  OrganizationContactRequest,
  SendContactCodeRequest,
  VerifyContactRequest,
  OrganizationProfileDto,
  OwnershipType,
  HospitalType,
  UpdateHospitalRequest,
  AppointHeadRequest,
  AssignDesksRequest,
  CreateDeskRequest,
  CreateDepartmentRequest,
  CreateHospitalRequest,
  CreateHospitalResultDto,
  CreateStaffRequest,
  CreateStaffResultDto,
  DepartmentDto,
  HospitalDto,
  ReceptionDeskDto,
  Position,
  SetDeskDepartmentsRequest,
  StaffDto,
  UpdateDeskRequest,
  UpdateHospitalSettingsRequest,
  UpdateStaffRequest,
} from '../../dto';
import { DIAL_CODE, contactName, fullMobile, phoneDigits } from '../../lib/contact';
import { checkRegistrations, findCountry } from '../../lib/orgRules';
import { checkAddress, checkEmail } from '../address';
import { canonicalTimeZone } from '../../lib/timezones';
import { confirmPassword } from '../confirm';
import { checkSubscription } from './plans';
import { approvedAt } from '../approval';
import { audit } from '../audit';
import { defineHandler, fail, invalid, requireHospital, requirePositionIn } from '../ctx';
import type { MockCtx } from '../ctx';
import { ApiError } from '../../api/errors';
import { CommitThenThrow, uid } from '../db';
import { queueNotification } from '../notify';
import { membershipActive } from '../db';
import type { MockDb, MockMembership, MockUser } from '../db';

/** Positions a client admin may hand out; DEPT_HEAD only comes from `appointHead`. */
const ASSIGNABLE_POSITIONS: Position[] = ['CLIENT_ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST'];

const DEFAULT_SETTINGS = { cancelBeforeHours: 4, refundPercent: 80, slotHoldMinutes: 5 };

/** Departments whose desks the user works at in `hospitalId` (union of the departments of their desks). */
export function visibleDepartmentIds(db: MockDb, userId: string, hospitalId: string): string[] {
  const membership = db.memberships.find((m) => m.userId === userId && m.hospitalId === hospitalId);
  if (!membership) return [];
  const out = new Set<string>();
  for (const desk of db.desks) {
    if (desk.hospitalId === hospitalId && membershipActive(membership) && membership.deskIds.includes(desk.id)) for (const d of desk.departmentIds) out.add(d);
  }
  return [...out];
}

function hospitalOrThrow(db: MockDb, hospitalId: string): HospitalDto {
  const h = db.hospitals.find((x) => x.id === hospitalId);
  if (!h) fail(404, 'NOT_FOUND', 'Hospital not found');
  return h;
}

function deskOrThrow(db: MockDb, hospitalId: string, deskId: string): ReceptionDeskDto {
  const d = db.desks.find((x) => x.id === deskId && x.hospitalId === hospitalId);
  if (!d) fail(404, 'NOT_FOUND', 'Desk not found');
  return d;
}

function membershipOrThrow(db: MockDb, hospitalId: string, userId: string): { user: MockUser; membership: MockMembership } {
  const membership = db.memberships.find((m) => m.hospitalId === hospitalId && m.userId === userId);
  const user = db.users.find((u) => u.id === userId);
  if (!membership || !user) fail(404, 'NOT_FOUND', 'Staff member not found in this hospital');
  return { user, membership };
}

function toStaffDto(m: MockMembership, user: MockUser): StaffDto {
  const dto: StaffDto = {
    id: user.id,
    hospitalId: m.hospitalId,
    name: user.name,
    positions: [...m.positions],
    deskIds: [...m.deskIds],
    active: membershipActive(m),
    email: user.email ?? '',
  };
  if (user.phone) dto.phone = user.phone;
  if (user.designation) dto.designation = user.designation;
  if (user.preferredLanguage) dto.preferredLanguage = user.preferredLanguage;
  if (user.address) dto.address = { ...user.address };
  if (m.doctorProfileId) dto.doctorProfileId = m.doctorProfileId;
  return dto;
}

function staffDto(db: MockDb, hospitalId: string, userId: string): StaffDto {
  const { user, membership } = membershipOrThrow(db, hospitalId, userId);
  return toStaffDto(membership, user);
}

function validateSettings(s: UpdateHospitalSettingsRequest | undefined): void {
  const errors: Record<string, string> = {};
  if (!Number.isInteger(s?.cancelBeforeHours) || (s?.cancelBeforeHours as number) < 0) errors.cancelBeforeHours = 'Enter a whole number of hours, 0 or more';
  if (!Number.isInteger(s?.refundPercent) || (s?.refundPercent as number) < 0 || (s?.refundPercent as number) > 100) errors.refundPercent = 'Enter a percent from 0 to 100';
  if (Object.keys(errors).length > 0) invalid(errors);
}

function randomPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 10 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

/** Staff emails are unique platform-wide (patients are not counted). */
function emailTaken(db: MockDb, email: string, exceptUserId?: string): boolean {
  return db.users.some((u) => u.kind === 'STAFF' && u.id !== exceptUserId && u.email?.toLowerCase() === email);
}

/** Checks the details shared by create and update: name, type, address, phone and contacts. */
const WEBSITE = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#].*)?$/i;
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * Checks the organization profile. Legal name and ownership are required; registration and licensing values are
 * checked against the address country's configuration (`checkRegistrations`): which fields exist, which are required
 * for this ownership and type, and their format.
 */
/**
 * Checks the organization profile. Registrations, website and year established belong to the client admin
 * (hospital.updateRegistrations): here they are optional, only their format is checked, and when left out the
 * `previous` values stay.
 */
function checkProfile(
  db: MockDb, body: OrganizationProfileDto | undefined, country: string, type: HospitalType, now: Date, errors: Record<string, string>, previous?: OrganizationProfileDto,
): OrganizationProfileDto {
  const legalName = text(body?.legalName);
  if (!legalName) errors.legalName = 'Enter the legal organization name';
  const ownershipType = body?.ownershipType as OwnershipType;
  if (!OWNERSHIP_TYPES.includes(ownershipType)) errors.ownershipType = 'Choose the ownership type';
  const ownershipOther = text(body?.ownershipOther);
  if (ownershipType === 'OTHER' && !ownershipOther) errors.ownershipOther = 'Describe the ownership';
  const config = findCountry(db.countryConfigs, country);
  const registrations = body?.registrations !== undefined
    ? checkRegistrations(config, ownershipType, type, body.registrations, errors, false)
    // Kept, less any key the country no longer defines.
    : Object.fromEntries(Object.entries(previous?.registrations ?? {}).filter(([k]) => config.registrationFields.some((f) => f.key === k)));
  const extra = checkWebsiteAndYear(body?.website !== undefined ? body.website : previous?.website, body?.yearEstablished !== undefined ? body.yearEstablished : previous?.yearEstablished, now, errors);

  const profile: OrganizationProfileDto = { legalName, ownershipType, registrations, ...extra };
  if (ownershipType === 'OTHER') profile.ownershipOther = ownershipOther;
  return profile;
}

/** Website and year established: both optional; the format and range are checked. */
function checkWebsiteAndYear(rawWebsite: unknown, year: number | null | undefined, now: Date, errors: Record<string, string>): Pick<OrganizationProfileDto, 'website' | 'yearEstablished'> {
  const out: Pick<OrganizationProfileDto, 'website' | 'yearEstablished'> = {};
  const website = text(rawWebsite);
  if (website && !WEBSITE.test(website)) errors.website = 'Enter a web address such as www.example.com';
  else if (website) out.website = website;
  const thisYear = now.getUTCFullYear();
  if (year !== undefined && year !== null && (!Number.isInteger(year) || year < 1800 || year > thisYear)) errors.yearEstablished = `Enter a year from 1800 to ${thisYear}`;
  else if (typeof year === 'number') out.yearEstablished = year;
  return out;
}

/**
 * The client admin's registration and licensing details: the country's fields (required ones enforced, following the
 * ownership and organization type), website and year established. Replaces all three.
 */
function updateRegistrations(ctx: MockCtx, hospitalId: string, body: UpdateRegistrationsRequest): HospitalDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN', 'PLATFORM_ADMIN');
  const h = hospitalOrThrow(ctx.db, hospitalId);
  const errors: Record<string, string> = {};
  const registrations = checkRegistrations(findCountry(ctx.db.countryConfigs, h.address.country), h.ownershipType, h.type, body?.registrations, errors);
  const extra = checkWebsiteAndYear(body?.website, body?.yearEstablished, ctx.now(), errors);
  if (Object.keys(errors).length) invalid(errors);
  h.registrations = registrations;
  delete h.website;
  delete h.yearEstablished;
  Object.assign(h, extra);
  audit(ctx, 'UPDATE_REGISTRATIONS', 'Hospital', h.id, undefined, { hospitalId });
  return h;
}


const PROFILE_KEYS = ['legalName', 'ownershipType', 'ownershipOther', 'registrations', 'website', 'yearEstablished'] as const;

const NAME_MAX = 60;
const UNVERIFIED = { status: 'UNVERIFIED' as const };

/** True when nothing of a contact was filled in (an optional secondary contact left empty). */
function contactBlank(v: OrganizationContactRequest | null | undefined): boolean {
  return !v || ![v.firstName, v.middleName, v.lastName, v.designation, v.email, v.mobile].some((x) => text(x));
}

/**
 * Checks a contact person (primary or secondary, errors under `primaryContact.*` / `secondaryContact.*`): first and
 * last name, designation, email and mobile required; the dialing code and language default from the country. A
 * channel keeps its verification while its email / full mobile is unchanged.
 */
function checkContactPerson(
  value: OrganizationContactRequest | undefined, k: string, country: CountryConfigDto, previous: OrganizationContactDto | undefined, errors: Record<string, string>,
): OrganizationContactDto {
  const firstName = text(value?.firstName);
  const middleName = text(value?.middleName);
  const lastName = text(value?.lastName);
  if (!firstName) errors[`${k}.firstName`] = 'Enter the first name';
  if (!lastName) errors[`${k}.lastName`] = 'Enter the last name';
  for (const [f, v] of [['firstName', firstName], ['middleName', middleName], ['lastName', lastName]] as const) {
    if (v.length > NAME_MAX) errors[`${k}.${f}`] = `Use at most ${NAME_MAX} characters`;
  }
  const designation = text(value?.designation);
  if (!designation) errors[`${k}.designation`] = 'Enter the designation, e.g. Hospital director';
  const email = checkEmail(value?.email, `${k}.email`, errors);
  const dialCode = phoneDigits(value?.dialCode) || country.dialCode;
  if (!DIAL_CODE.test(dialCode)) errors[`${k}.dialCode`] = 'Enter the dialing code, e.g. +977';
  const mobile = phoneDigits(value?.mobile);
  if (!mobile) errors[`${k}.mobile`] = 'Enter the mobile number';
  else if (!/^\d{4,14}$/.test(mobile)) errors[`${k}.mobile`] = 'Enter digits only, without the dialing code';
  else if (dialCode.length - 1 + mobile.length > 15) errors[`${k}.mobile`] = 'This number is too long';
  const preferredLanguage = (value?.preferredLanguage || country.defaultLanguage) as ContactLanguage;
  if (!CONTACT_LANGUAGES.includes(preferredLanguage)) errors[`${k}.preferredLanguage`] = 'Choose a language';

  const same = (a: string | undefined, b: string) => (a ?? '').toLowerCase() === b.toLowerCase();
  const contact: OrganizationContactDto = {
    firstName, lastName, designation, email, dialCode, mobile, preferredLanguage,
    verification: {
      email: previous && same(previous.email, email) ? previous.verification.email : UNVERIFIED,
      mobile: previous && same(fullMobile(previous), `${dialCode} ${mobile}`) ? previous.verification.mobile : UNVERIFIED,
    },
  };
  if (middleName) contact.middleName = middleName;
  return contact;
}

function checkDetails(ctx: MockCtx, body: UpdateHospitalRequest | CreateHospitalRequest | undefined, errors: Record<string, string>, previous?: HospitalDto) {
  if (!body?.name?.trim()) errors.name = 'Enter the display name';
  if (!body?.phone?.trim()) errors.phone = 'Enter the business phone';
  else if (!/^[0-9+()\-\s]{6,20}$/.test(body.phone.trim())) errors.phone = 'Enter a valid phone number';
  const businessEmail = text(body?.businessEmail) ? checkEmail(body?.businessEmail, 'businessEmail', errors) : undefined;
  if (!HOSPITAL_TYPES.includes(body?.type as HospitalType)) errors.type = 'Choose the organization type';
  const address = checkAddress(body?.address, 'address', errors, ctx.db.countryConfigs);
  const country = findCountry(ctx.db.countryConfigs, address.country);
  const timeZone = canonicalTimeZone(body?.timeZone);
  if (!text(body?.timeZone)) errors.timeZone = 'Choose the time zone';
  else if (!timeZone) errors.timeZone = 'Use a time-zone identifier such as Asia/Kathmandu';
  const profile = checkProfile(ctx.db, body, address.country, body?.type as HospitalType, ctx.now(), errors, previous);
  const primaryContact = checkContactPerson(body?.primaryContact, 'primaryContact', country, previous?.primaryContact, errors);
  const secondaryContact = contactBlank(body?.secondaryContact)
    ? undefined
    : checkContactPerson(body?.secondaryContact, 'secondaryContact', country, previous?.secondaryContact, errors);
  return {
    name: body?.name?.trim() ?? '', type: body?.type as HospitalType, phone: body?.phone?.trim() ?? '', businessEmail, timeZone: timeZone ?? '',
    address, profile, primaryContact, secondaryContact,
  };
}

/** Creates a hospital and its first client admin (also used when a partner request is approved). */
export function createHospital(ctx: MockCtx, body: CreateHospitalRequest): CreateHospitalResultDto {
  const errors: Record<string, string> = {};
  const code = body?.code?.trim().toUpperCase() ?? '';
  if (!code) errors.code = 'Code is required';
  else if (ctx.db.hospitals.some((h) => h.code.toUpperCase() === code)) errors.code = 'This hospital code is already used';
  const { name, type, phone, businessEmail, timeZone, address, profile, primaryContact, secondaryContact } = checkDetails(ctx, body, errors);
  // The client admin: the same fields as a contact (errors under `admin.*`), or just a name and email.
  const country = findCountry(ctx.db.countryConfigs, address.country);
  const admin = body?.admin ? checkContactPerson(body.admin, 'admin', country, undefined, errors) : undefined;
  const adminName = admin ? [admin.firstName, admin.middleName, admin.lastName].filter(Boolean).join(' ') : text(body?.adminName);
  if (!admin && !adminName) errors.adminName = 'This field is required';
  const emailKey = admin ? 'admin.email' : 'adminEmail';
  const adminEmail = admin ? admin.email : checkEmail(body?.adminEmail, 'adminEmail', errors);
  if (!errors[emailKey] && emailTaken(ctx.db, adminEmail)) errors[emailKey] = 'This email is already used';
  const subscription = checkSubscription(ctx, body?.subscription, errors);
  const settings = { ...DEFAULT_SETTINGS, ...(body?.settings ?? {}) };
  if (body?.settings) {
    try {
      validateSettings(settings);
    } catch {
      errors.settings = 'Check the cancellation window and refund percent';
    }
  }
  if (Object.keys(errors).length > 0) invalid(errors);

  const hospital: HospitalDto = {
    id: `hos-${code.toLowerCase()}`,
    code,
    name,
    type,
    ...profile,
    address,
    phone,
    timeZone,
    primaryContact,
    // Not live until the primary contact's email is verified (verifyContact activates it).
    active: false,
    subscription: subscription!,
    settings,
  };
  if (businessEmail) hospital.businessEmail = businessEmail;
  if (secondaryContact) hospital.secondaryContact = secondaryContact;
  ctx.db.hospitals.push(hospital);
  const initialPassword = randomPassword();
  const user: MockUser = { id: uid('usr'), name: adminName, password: initialPassword, email: adminEmail, kind: 'STAFF', globalPositions: [], active: true };
  if (admin) Object.assign(user, { phone: `${admin.dialCode} ${admin.mobile}`, designation: admin.designation, preferredLanguage: admin.preferredLanguage });
  ctx.db.users.push(user);
  const membership: MockMembership = { userId: user.id, hospitalId: hospital.id, positions: ['CLIENT_ADMIN'], deskIds: [], headOfDepartmentIds: [] };
  ctx.db.memberships.push(membership);
  audit(ctx, 'CREATE', 'Hospital', hospital.id, undefined, { hospitalId: hospital.id });
  return { hospital, admin: toStaffDto(membership, user), initialPassword };
}

function update(ctx: MockCtx, hospitalId: string, body: UpdateHospitalRequest): HospitalDto {
  const h = hospitalOrThrow(ctx.db, hospitalId);
  const errors: Record<string, string> = {};
  const d = checkDetails(ctx, body, errors, h);
  if (Object.keys(errors).length > 0) invalid(errors);
  for (const k of PROFILE_KEYS) delete h[k];
  Object.assign(h, {
    name: d.name, type: d.type, ...d.profile, phone: d.phone, timeZone: d.timeZone, address: d.address, primaryContact: d.primaryContact,
  });
  if (d.businessEmail) h.businessEmail = d.businessEmail;
  else delete h.businessEmail;
  if (d.secondaryContact) h.secondaryContact = d.secondaryContact;
  else delete h.secondaryContact;
  // Codes sent to an address or number that changed (or a removed contact) are void.
  ctx.db.contactCodes = ctx.db.contactCodes.filter((c) => {
    if (c.hospitalId !== h.id) return true;
    const person = contactOf(h, c.contact ?? 'PRIMARY');
    return !!person && c.sentTo === sentToOf(person, c.channel);
  });
  audit(ctx, 'UPDATE', 'Hospital', h.id, undefined, { hospitalId });
  return h;
}

const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const CHANNELS: ContactChannel[] = ['EMAIL', 'MOBILE'];

const ROLES: ContactRole[] = ['PRIMARY', 'SECONDARY'];

const channelKey = (c: ContactChannel) => (c === 'EMAIL' ? 'email' : 'mobile');
const contactOf = (h: HospitalDto, role: ContactRole) => (role === 'PRIMARY' ? h.primaryContact : h.secondaryContact);
const sentToOf = (p: OrganizationContactDto, channel: ContactChannel) => (channel === 'EMAIL' ? p.email : fullMobile(p));

/** The contact and channel a code request names; 422 when the hospital has no such contact. */
function codeTarget(h: HospitalDto, body: SendContactCodeRequest | VerifyContactRequest | undefined) {
  const role = body?.contact ?? 'PRIMARY';
  const channel = body?.channel;
  if (!ROLES.includes(role)) invalid({ contact: 'Choose PRIMARY or SECONDARY' });
  if (!CHANNELS.includes(channel as ContactChannel)) invalid({ channel: 'Choose EMAIL or MOBILE' });
  const person = contactOf(h, role);
  if (!person) invalid({ contact: 'This hospital has no secondary contact' });
  return { role, channel: channel as ContactChannel, person: person as OrganizationContactDto };
}

/** Sends a 6-digit code to a contact's email or mobile; the channel becomes PENDING. */
function sendContactCode(ctx: MockCtx, hospitalId: string, body: SendContactCodeRequest): ContactCodeSentDto {
  const h = hospitalOrThrow(ctx.db, hospitalId);
  const { role, channel, person } = codeTarget(h, body);
  if (person.verification[channelKey(channel)].status === 'VERIFIED') invalid({ channel: 'This is already verified' });
  const now = ctx.now();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const sentTo = sentToOf(person, channel);
  const expiresAt = new Date(now.getTime() + CODE_MINUTES * 60_000).toISOString();
  ctx.db.contactCodes = ctx.db.contactCodes.filter((c) => !(c.hospitalId === h.id && (c.contact ?? 'PRIMARY') === role && c.channel === channel));
  ctx.db.contactCodes.push({ hospitalId: h.id, contact: role, channel, sentTo, code, expiresAt, attempts: 0 });
  person.verification[channelKey(channel)] = { status: 'PENDING', sentAt: now.toISOString() };
  queueNotification(ctx.db, channel === 'EMAIL' ? 'EMAIL' : 'SMS', sentTo, 'CONTACT_CODE', {
    code, name: contactName(person), role: role === 'PRIMARY' ? 'primary' : 'secondary', org: h.name, minutes: String(CODE_MINUTES), hospitalId: h.id,
  });
  audit(ctx, 'SEND_CODE', 'Hospital', h.id, undefined, { hospitalId: h.id });
  return { contact: role, channel, sentTo, expiresAt };
}

/**
 * Confirms a code; the channel becomes VERIFIED. A verified primary email activates a hospital that has never been
 * live; the secondary contact's verification is recorded only.
 */
function verifyContact(ctx: MockCtx, hospitalId: string, body: VerifyContactRequest): HospitalDto {
  const h = hospitalOrThrow(ctx.db, hospitalId);
  const { role, channel, person } = codeTarget(h, body);
  const row = ctx.db.contactCodes.find((c) => c.hospitalId === h.id && (c.contact ?? 'PRIMARY') === role && c.channel === channel);
  const now = ctx.now();
  if (!row || row.expiresAt < now.toISOString() || row.attempts >= CODE_TRIES) invalid({ code: 'This code has expired; send a new one' });
  if (text(body?.code) !== row.code) {
    row.attempts += 1;
    throw new CommitThenThrow(new ApiError(422, 'VALIDATION', 'Validation failed', { code: row.attempts >= CODE_TRIES ? 'Too many wrong codes; send a new one' : 'Wrong code' }));
  }
  ctx.db.contactCodes = ctx.db.contactCodes.filter((c) => c !== row);
  person.verification[channelKey(channel)] = {
    status: 'VERIFIED', sentAt: person.verification[channelKey(channel)].sentAt, verifiedAt: now.toISOString(), verifiedBy: ctx.session!.user.id,
  };
  if (role === 'PRIMARY' && channel === 'EMAIL' && !h.activatedAt) {
    h.active = true;
    h.activatedAt = now.toISOString();
  }
  audit(ctx, 'VERIFY_CONTACT', 'Hospital', h.id, undefined, { hospitalId: h.id });
  return h;
}

function updateSettings(ctx: MockCtx, hospitalId: string, body: UpdateHospitalSettingsRequest): HospitalDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN', 'PLATFORM_ADMIN');
  const h = hospitalOrThrow(ctx.db, hospitalId);
  validateSettings(body);
  h.settings = { ...h.settings, cancelBeforeHours: body.cancelBeforeHours, refundPercent: body.refundPercent };
  audit(ctx, 'UPDATE', 'Hospital', h.id, undefined, { hospitalId });
  return h;
}

function createDepartment(ctx: MockCtx, hospitalId: string, body: CreateDepartmentRequest): DepartmentDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  hospitalOrThrow(ctx.db, hospitalId);
  const name = body?.name?.trim() ?? '';
  if (!name) invalid({ name: 'Name is required' });
  if (ctx.db.departments.some((d) => d.hospitalId === hospitalId && d.name.toLowerCase() === name.toLowerCase())) invalid({ name: 'This department already exists' });
  const dept: DepartmentDto = { id: uid('dep'), hospitalId, name };
  ctx.db.departments.push(dept);
  audit(ctx, 'CREATE', 'Department', dept.id, undefined, { hospitalId });
  return dept;
}

function appointHead(ctx: MockCtx, hospitalId: string, departmentId: string, body: AppointHeadRequest): DepartmentDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  const dept = ctx.db.departments.find((d) => d.id === departmentId && d.hospitalId === hospitalId);
  if (!dept) fail(404, 'NOT_FOUND', 'Department not found');
  const target = ctx.db.memberships.find((m) => m.hospitalId === hospitalId && m.userId === body?.userId);
  const user = ctx.db.users.find((u) => u.id === body?.userId);
  if (!target || !user || user.kind !== 'STAFF' || !user.active || !membershipActive(target)) invalid({ userId: 'Choose an active staff member of this hospital' });

  if (dept.headUserId && dept.headUserId !== body.userId) {
    const prev = ctx.db.memberships.find((m) => m.hospitalId === hospitalId && m.userId === dept.headUserId);
    if (prev) {
      prev.headOfDepartmentIds = prev.headOfDepartmentIds.filter((d) => d !== departmentId);
      if (prev.headOfDepartmentIds.length === 0) prev.positions = prev.positions.filter((r) => r !== 'DEPT_HEAD');
    }
  }
  dept.headUserId = body.userId;
  if (!target.headOfDepartmentIds.includes(departmentId)) target.headOfDepartmentIds.push(departmentId);
  if (!target.positions.includes('DEPT_HEAD')) target.positions.push('DEPT_HEAD');
  audit(ctx, 'APPOINT_HEAD', 'Department', dept.id, undefined, { hospitalId });
  return dept;
}

function createDesk(ctx: MockCtx, hospitalId: string, body: CreateDeskRequest): ReceptionDeskDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  hospitalOrThrow(ctx.db, hospitalId);
  const name = body?.name?.trim() ?? '';
  if (!name) invalid({ name: 'Name is required' });
  const desk: ReceptionDeskDto = { id: uid('desk'), hospitalId, name, departmentIds: [] };
  ctx.db.desks.push(desk);
  audit(ctx, 'CREATE', 'ReceptionDesk', desk.id, undefined, { hospitalId });
  return desk;
}

function updateDesk(ctx: MockCtx, hospitalId: string, deskId: string, body: UpdateDeskRequest): ReceptionDeskDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  const desk = deskOrThrow(ctx.db, hospitalId, deskId);
  const name = body?.name?.trim() ?? '';
  if (!name) invalid({ name: 'Name is required' });
  desk.name = name;
  audit(ctx, 'UPDATE', 'ReceptionDesk', desk.id, undefined, { hospitalId });
  return desk;
}

/** The head sets which of their own departments the desk serves; links to departments they do not head are never changed. */
function setDeskDepartments(ctx: MockCtx, hospitalId: string, deskId: string, body: SetDeskDepartmentsRequest): ReceptionDeskDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  const desk = deskOrThrow(ctx.db, hospitalId, deskId);
  if (!Array.isArray(body?.departmentIds)) invalid({ departmentIds: 'Departments are required' });
  if (body.departmentIds.some((d) => !ctx.db.departments.some((x) => x.id === d && x.hospitalId === hospitalId))) invalid({ departmentIds: 'Every department must belong to this hospital' });
  desk.departmentIds = body.departmentIds.filter((d, i, a) => a.indexOf(d) === i);
  audit(ctx, 'UPDATE', 'ReceptionDesk', desk.id, undefined, { hospitalId });
  return desk;
}

function checkPositions(positions: Position[] | undefined, allowKept: Position[] = []): Record<string, string> {
  if (!Array.isArray(positions) || positions.length === 0) return { positions: 'Choose at least one position' };
  if (positions.some((r) => r === 'DEPT_HEAD' && !allowKept.includes('DEPT_HEAD'))) fail(403, 'FORBIDDEN', 'Department heads are appointed per department (appointHead)');
  if (positions.some((r) => !ASSIGNABLE_POSITIONS.includes(r) && !allowKept.includes(r))) return { positions: 'This position cannot be given here' };
  return {};
}

function validateDesks(db: MockDb, hospitalId: string, deskIds: string[]): string | undefined {
  if (!Array.isArray(deskIds)) return 'Desks are required';
  if (deskIds.some((d) => !db.desks.some((x) => x.id === d && x.hospitalId === hospitalId))) return 'Every desk must belong to this hospital';
  return undefined;
}

/** A doctor login needs the doctor APPROVED at this hospital, with an assignment (active or not) here. */
function doctorLinkError(db: MockDb, hospitalId: string, profileId: string | undefined): string | undefined {
  const profile = db.doctorProfiles.find((p) => p.id === profileId);
  if (!profile) return 'Choose an existing doctor profile';
  if (!approvedAt(db, profile.id, hospitalId)) return 'The doctor must be approved at this hospital';
  if (!db.assignments.some((a) => a.doctorProfileId === profile.id && a.hospitalId === hospitalId)) return 'The doctor is not assigned to a department of this hospital';
  return undefined;
}

/** A doctor whose profile already has a login gets a membership here on that login; its password is never touched. */
function attachDoctor(ctx: MockCtx, hospitalId: string, body: CreateStaffRequest): CreateStaffResultDto | undefined {
  if (!body?.positions?.includes('DOCTOR') || !body.doctorProfileId) return undefined;
  const existing = ctx.db.memberships.find((m) => m.doctorProfileId === body.doctorProfileId && m.positions.includes('DOCTOR'));
  if (!existing) return undefined;
  const errors: Record<string, string> = {};
  const docError = doctorLinkError(ctx.db, hospitalId, body.doctorProfileId);
  if (docError) errors.doctorProfileId = docError;
  if (ctx.db.memberships.some((m) => m.userId === existing.userId && m.hospitalId === hospitalId)) errors.doctorProfileId = 'This doctor already has a login in this hospital';
  const positions = [...new Set(body.positions)];
  if (positions.some((r) => r !== 'DOCTOR' && r !== 'PHARMACIST')) errors.positions = 'This position cannot be given here';
  if (Object.keys(errors).length > 0) invalid(errors);
  const user = ctx.db.users.find((u) => u.id === existing.userId) as MockUser;
  const membership: MockMembership = { userId: user.id, hospitalId, positions, deskIds: [], headOfDepartmentIds: [], doctorProfileId: body.doctorProfileId };
  ctx.db.memberships.push(membership);
  audit(ctx, 'CREATE', 'Staff', user.id, undefined, { hospitalId });
  return { staff: toStaffDto(membership, user), created: false };
}

function createStaff(ctx: MockCtx, hospitalId: string, body: CreateStaffRequest): CreateStaffResultDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  hospitalOrThrow(ctx.db, hospitalId);
  const attached = attachDoctor(ctx, hospitalId, body);
  if (attached) return attached;
  const errors: Record<string, string> = { ...checkPositions(body?.positions) };
  if (!body?.name?.trim()) errors.name = 'Name is required';
  if (!body?.password || body.password.length < 6) errors.password = 'Password must be at least 6 characters';
  const email = checkEmail(body?.email, 'email', errors);
  if (!errors.email && emailTaken(ctx.db, email)) errors.email = 'This email is already used';
  const address = checkAddress(body?.address, 'address', errors, ctx.db.countryConfigs);
  const deskIds = body?.deskIds ?? [];
  const deskError = validateDesks(ctx.db, hospitalId, deskIds);
  if (deskError) errors.deskIds = deskError;
  else if (deskIds.length > 0 && !body.positions?.includes('RECEPTIONIST')) errors.deskIds = 'Only receptionists work at desks';
  if (body?.positions?.includes('DOCTOR')) {
    const docError = doctorLinkError(ctx.db, hospitalId, body.doctorProfileId);
    if (docError) errors.doctorProfileId = docError;
  } else if (body?.doctorProfileId) errors.doctorProfileId = 'Only doctors have a doctor profile';
  if (Object.keys(errors).length > 0) invalid(errors);

  const user: MockUser = { id: uid('usr'), name: body.name.trim(), password: body.password, email, address, kind: 'STAFF', globalPositions: [], active: true };
  if (body.phone?.trim()) user.phone = body.phone.trim();
  const membership: MockMembership = { userId: user.id, hospitalId, positions: [...new Set(body.positions)], deskIds: [...new Set(deskIds)], headOfDepartmentIds: [] };
  if (body.doctorProfileId) membership.doctorProfileId = body.doctorProfileId;
  ctx.db.users.push(user);
  ctx.db.memberships.push(membership);
  audit(ctx, 'CREATE', 'Staff', user.id, undefined, { hospitalId });
  return { staff: toStaffDto(membership, user), created: true };
}

function updateStaff(ctx: MockCtx, hospitalId: string, userId: string, body: UpdateStaffRequest): StaffDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  const { user, membership } = membershipOrThrow(ctx.db, hospitalId, userId);
  const heads = membership.headOfDepartmentIds.length > 0;
  let positions: Position[] | undefined;
  if (body?.positions !== undefined) {
    // DEPT_HEAD may stay on someone who already holds it, but is never granted here.
    const errors = checkPositions(body.positions, membership.positions.includes('DEPT_HEAD') ? ['DEPT_HEAD'] : []);
    if (Object.keys(errors).length > 0) invalid(errors);
    positions = [...new Set<Position>([...body.positions, ...(heads ? (['DEPT_HEAD'] as Position[]) : [])])];
  }
  const errors: Record<string, string> = {};
  if (body?.name !== undefined && !body.name.trim()) errors.name = 'Name is required';
  const email = body?.email !== undefined ? checkEmail(body.email, 'email', errors) : undefined;
  if (email && !errors.email && emailTaken(ctx.db, email, user.id)) errors.email = 'This email is already used';
  const address = body?.address !== undefined ? checkAddress(body.address, 'address', errors, ctx.db.countryConfigs) : undefined;
  if (Object.keys(errors).length > 0) invalid(errors);
  if (positions?.includes('DOCTOR') && !membership.doctorProfileId) invalid({ positions: 'A doctor needs a doctor profile; create the login with one' });
  if (positions) {
    membership.positions = positions;
    if (!positions.includes('RECEPTIONIST')) membership.deskIds = [];
  }
  if (body?.name !== undefined) user.name = body.name.trim();
  if (email !== undefined) user.email = email;
  if (address) user.address = address;
  if (body?.phone !== undefined) {
    if (body.phone.trim()) user.phone = body.phone.trim();
    else delete user.phone;
  }
  if (body?.active !== undefined) membership.active = body.active;
  audit(ctx, 'UPDATE', 'Staff', user.id, undefined, { hospitalId });
  return toStaffDto(membership, user);
}

function assignDesks(ctx: MockCtx, hospitalId: string, userId: string, body: AssignDesksRequest): StaffDto {
  requirePositionIn(ctx, hospitalId, 'CLIENT_ADMIN');
  const { user, membership } = membershipOrThrow(ctx.db, hospitalId, userId);
  const deskError = validateDesks(ctx.db, hospitalId, body?.deskIds);
  if (deskError) invalid({ deskIds: deskError });
  if (!membership.positions.includes('RECEPTIONIST')) invalid({ userId: 'Only receptionists work at desks' });
  membership.deskIds = [...new Set(body.deskIds)];
  audit(ctx, 'UPDATE', 'Staff', user.id, undefined, { hospitalId });
  return toStaffDto(membership, user);
}

/** Replaces the hospital's subscription (e.g. a paid one after the free trial, a renewal or another plan); audited. */
function changeSubscription(ctx: MockCtx, hospitalId: string, body: ChooseSubscriptionRequest): HospitalDto {
  const h = hospitalOrThrow(ctx.db, hospitalId);
  const errors: Record<string, string> = {};
  const subscription = checkSubscription(ctx, body, errors, h.subscription);
  if (Object.keys(errors).length) invalid(errors);
  h.subscription = subscription!;
  audit(ctx, 'CHANGE_SUBSCRIPTION', 'Hospital', h.id, undefined, { hospitalId: h.id });
  return h;
}

/** Switches a hospital on; one that has never been live needs its primary contact's email verified first. */
function activate(ctx: MockCtx, hospitalId: string): HospitalDto {
  const h = hospitalOrThrow(ctx.db, hospitalId);
  if (h.active) invalid({ active: 'The hospital is already active' });
  if (!h.activatedAt && h.primaryContact.verification.email.status !== 'VERIFIED') invalid({ active: "Verify the primary contact's email before activating the hospital" });
  h.active = true;
  h.activatedAt ??= ctx.now().toISOString();
  delete h.deactivatedAt;
  delete h.deactivationReason;
  audit(ctx, 'ACTIVATE', 'Hospital', h.id, undefined, { hospitalId: h.id });
  return h;
}

/** Switches a hospital off after the platform admin re-enters their password: hidden from patients, no new bookings. */
function deactivate(ctx: MockCtx, hospitalId: string, body: ConfirmPasswordRequest): HospitalDto {
  const h = hospitalOrThrow(ctx.db, hospitalId);
  if (!h.active) invalid({ active: 'The hospital is already inactive' });
  const reason = confirmPassword(ctx, body);
  h.active = false;
  h.deactivatedAt = ctx.now().toISOString();
  if (reason) h.deactivationReason = reason;
  else delete h.deactivationReason;
  audit(ctx, 'DEACTIVATE', 'Hospital', h.id, undefined, { hospitalId: h.id });
  return h;
}

export const hospitalHandlers = {
  'hospital.changeSubscription': defineHandler((ctx, req) => changeSubscription(ctx, req.params.hospitalId, req.body as ChooseSubscriptionRequest)),
  'hospital.activate': defineHandler((ctx, req) => activate(ctx, req.params.hospitalId)),
  'hospital.deactivate': defineHandler((ctx, req) => deactivate(ctx, req.params.hospitalId, req.body as ConfirmPasswordRequest)),
  'hospital.create': defineHandler((ctx, req) => createHospital(ctx, req.body as CreateHospitalRequest)),
  'hospital.update': defineHandler((ctx, req) => update(ctx, req.params.hospitalId, req.body as UpdateHospitalRequest)),
  'hospital.sendContactCode': defineHandler((ctx, req) => sendContactCode(ctx, req.params.hospitalId, req.body as SendContactCodeRequest)),
  'hospital.verifyContact': defineHandler((ctx, req) => verifyContact(ctx, req.params.hospitalId, req.body as VerifyContactRequest)),
  'hospital.list': defineHandler((ctx) => ctx.db.hospitals),
  'hospital.get': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    return hospitalOrThrow(ctx.db, req.params.hospitalId);
  }),
  'hospital.updateRegistrations': defineHandler((ctx, req) => updateRegistrations(ctx, req.params.hospitalId, req.body as UpdateRegistrationsRequest)),
  'hospital.updateSettings': defineHandler((ctx, req) => updateSettings(ctx, req.params.hospitalId, req.body as UpdateHospitalSettingsRequest)),
  'hospital.listDepartments': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    hospitalOrThrow(ctx.db, req.params.hospitalId);
    return ctx.db.departments.filter((d) => d.hospitalId === req.params.hospitalId);
  }),
  'hospital.createDepartment': defineHandler((ctx, req) => createDepartment(ctx, req.params.hospitalId, req.body as CreateDepartmentRequest)),
  'hospital.appointHead': defineHandler((ctx, req) => appointHead(ctx, req.params.hospitalId, req.params.departmentId, req.body as AppointHeadRequest)),
  'hospital.listDesks': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    hospitalOrThrow(ctx.db, req.params.hospitalId);
    return ctx.db.desks.filter((d) => d.hospitalId === req.params.hospitalId);
  }),
  'hospital.createDesk': defineHandler((ctx, req) => createDesk(ctx, req.params.hospitalId, req.body as CreateDeskRequest)),
  'hospital.updateDesk': defineHandler((ctx, req) => updateDesk(ctx, req.params.hospitalId, req.params.deskId, req.body as UpdateDeskRequest)),
  'hospital.setDeskDepartments': defineHandler((ctx, req) => setDeskDepartments(ctx, req.params.hospitalId, req.params.deskId, req.body as SetDeskDepartmentsRequest)),
  'hospital.listStaff': defineHandler((ctx, req) => {
    requireHospital(ctx, req.params.hospitalId);
    hospitalOrThrow(ctx.db, req.params.hospitalId);
    return ctx.db.memberships.filter((m) => m.hospitalId === req.params.hospitalId).map((m) => staffDto(ctx.db, m.hospitalId, m.userId));
  }),
  'hospital.createStaff': defineHandler((ctx, req) => createStaff(ctx, req.params.hospitalId, req.body as CreateStaffRequest)),
  'hospital.updateStaff': defineHandler((ctx, req) => updateStaff(ctx, req.params.hospitalId, req.params.userId, req.body as UpdateStaffRequest)),
  'hospital.assignDesks': defineHandler((ctx, req) => assignDesks(ctx, req.params.hospitalId, req.params.userId, req.body as AssignDesksRequest)),
};
