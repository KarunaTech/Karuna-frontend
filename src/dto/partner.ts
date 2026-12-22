import type { AddressDto, ContactPersonDto, IsoDate, IsoInstant } from './common';
import type { ChooseSubscriptionRequest } from './subscription';
import type { CreateHospitalResultDto, HospitalType, OrganizationProfileDto, OrganizationContactRequest } from './hospital';

/** Subscription plan an organization asks for. */
export type PartnerPlan = 'STARTER' | 'STANDARD' | 'ENTERPRISE' | 'UNDECIDED';

/** Every plan, in display order. */
export const PARTNER_PLANS: readonly PartnerPlan[] = ['STARTER', 'STANDARD', 'ENTERPRISE', 'UNDECIDED'];

/**
 * Where an onboarding request stands.
 * `SUBMITTED` (new) → `IN_REVIEW` (the platform team is verifying it and talking to the contact) → `APPROVED` (hospital created) or `REJECTED`.
 */
export type PartnerRequestStatus = 'SUBMITTED' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED';

/** Every status, in workflow order. */
export const PARTNER_REQUEST_STATUSES: readonly PartnerRequestStatus[] = ['SUBMITTED', 'IN_REVIEW', 'APPROVED', 'REJECTED'];

/** A contact person of an organization asking to join (name, phone and email). */
export type PartnerContactDto = ContactPersonDto;

/** A healthcare organization (future tenant) asks to join the platform (public; no login). */
export interface SubmitPartnerRequest {
  /** Legal or operating name of the organization (the tenant), e.g. `ABC Medical Center Pvt. Ltd.`. */
  organizationName: string;
  /** Kind of its main facility. */
  type: HospitalType;
  /** Registration or operating license number issued by the health authority. */
  registrationNumber: string;
  /** Tax ID (PAN / VAT), when given: 9 digits when the address country is Nepal, otherwise 4–20 letters, digits or dashes. The website form no longer asks for it. */
  panNumber?: string;
  /** Main phone of the organization, when given. The website form no longer asks for it; the approver enters the business phone. */
  phone?: string;
  /** General email of the organization, when given. The website form no longer asks for it. */
  email?: string;
  /** Website, when given, e.g. `www.example.com`. */
  website?: string;
  /** Address of the (main) facility: line 1, country, state and city, all required for every country. Line 2, district and postal code are not asked and are dropped; the approver adds them. */
  address: AddressDto;
  /** Number of facilities (physical or operational locations) to bring onto the platform (1 or more), when given. Not asked by the website form; likewise the bed and doctor counts. */
  facilityCount?: number;
  /** Number of inpatient beds (0 or more), when given. */
  bedCount?: number;
  /** Number of doctors (0 or more), when given. */
  doctorCount?: number;
  /** Main contact for onboarding (name, phone and email required). */
  primaryContact: PartnerContactDto;
  /** Second contact; optional, but when given every field is required. */
  secondaryContact?: PartnerContactDto;
  /** Plan the organization is interested in, when known. Stored as `UNDECIDED` when left out. */
  plan?: PartnerPlan;
  /** Date the organization would like to start taking bookings (today or later), when given. */
  preferredStartDate?: IsoDate;
  /** Anything else the platform team should know (at most 1000 characters). */
  message?: string;
  /** Must be true: the sender confirms the details and that they may act for the organization. */
  consent: boolean;
}

/** What the public sender gets back: the reference to quote when they call. */
export interface PartnerSubmittedDto {
  /** Human-readable reference, e.g. `ONB-1005`. */
  reference: string;
  /** Always `SUBMITTED`. */
  status: PartnerRequestStatus;
  /** When the request was received. */
  submittedAt: IsoInstant;
}

/** An onboarding request as the platform admin sees it. */
export interface PartnerRequestDto extends Omit<SubmitPartnerRequest, 'consent' | 'plan'> {
  /** Plan the organization is interested in; `UNDECIDED` when it did not say. */
  plan: PartnerPlan;
  /** Request id. */
  id: string;
  /** Human-readable reference, e.g. `ONB-1005`. */
  reference: string;
  /** Where the request stands. */
  status: PartnerRequestStatus;
  /** When the request was received. */
  submittedAt: IsoInstant;
  /** When the platform admin last changed the status. */
  reviewedAt?: IsoInstant;
  /** Platform admin who last changed the status. */
  reviewedBy?: string;
  /** Their display name (resolved at read time). */
  reviewedByName?: string;
  /** Note of the last status change (required for a rejection). */
  reviewNote?: string;
  /** Hospital created from this request, once `APPROVED`. */
  hospitalId?: string;
}

/** Filters the review queue. */
export interface PartnerRequestQuery {
  /** Only requests in this status. */
  status?: PartnerRequestStatus;
}

/** Platform admin moves a request to review or rejects it. Approval has its own endpoint. */
export interface SetPartnerStatusRequest {
  /** `IN_REVIEW` (only from `SUBMITTED`) or `REJECTED` (from `SUBMITTED` or `IN_REVIEW`). */
  status: 'IN_REVIEW' | 'REJECTED';
  /** Note for the record; required when rejecting. */
  note?: string;
}

/** Platform admin approves a request: the hospital and its first client admin are created from the request's details. */
/**
 * Approves a request: creates the hospital and its client admin. The organization profile follows the same rules as
 * `hospital.create`; left out, `legalName` defaults to the organization name, `website` to the request's website and
 * `registrations` to the request's registration / license number and tax id, put in the country's first
 * `HEALTHCARE_LICENSE` and `TAX` fields. `ownershipType` is always needed.
 */
export interface ApprovePartnerRequest extends Omit<OrganizationProfileDto, 'legalName'> {
  /** Legal organization name; defaults to the request's organization name. */
  legalName?: string;
  /**
   * Primary contact of the new hospital. Left out, it is built from the request's primary contact (name split into
   * first and last, phone as mobile) and fails without a designation, so send it.
   */
  primaryContact?: OrganizationContactRequest;
  /** Secondary contact of the new hospital; left out, the request's secondary contact (if any) is used like the primary, so send it. Send `null` to leave it out. */
  secondaryContact?: OrganizationContactRequest | null;
  /** The hospital's full address; left out, the request's address (which has no district or postal code). */
  address?: AddressDto;
  /** Plan and length of the subscription, starting today; left out, the active plan named like the request's `plan` (else the first active plan), for 12 months where it is offered. */
  subscription?: ChooseSubscriptionRequest;
  /** Time zone; defaults to the country's first. */
  timeZone?: string;
  /** Business phone (required); left out, the request's phone, if it has one. */
  phone?: string;
  /** Business email (optional); left out, the request's email. */
  businessEmail?: string;
  /** Short unique hospital code, e.g. `PKR`. */
  code: string;
  /** Display name of the new hospital; defaults to the request's organization name. */
  name?: string;
  /** Organization type; defaults to the request's type. */
  type?: HospitalType;
  /** Name of the client admin user to create (usually the primary contact). */
  adminName: string;
  /** Email of the client admin user to create; it is their login and must not be used yet. */
  adminEmail: string;
  /** Note for the record. */
  note?: string;
}

/** Result of approving a request: the new hospital and admin, plus the updated request. */
export interface ApprovePartnerResultDto extends CreateHospitalResultDto {
  /** The request, now `APPROVED` and linked to the hospital. */
  request: PartnerRequestDto;
}
