// Subscription plans the platform admin offers, and the subscription each hospital holds.
import type { IsoDate, IsoInstant, MoneyPaisa } from './common';

/** The lengths, in months, a plan can be offered for. */
export const PLAN_DURATIONS = [1, 3, 6, 12, 24, 36] as const;

/** Where care is given: outpatient / ambulatory, inpatient hospital, both, or another setting described in words. */
export type CareSetting = 'OUTPATIENT' | 'INPATIENT' | 'BOTH' | 'OTHER';
export const CARE_SETTINGS: readonly CareSetting[] = ['OUTPATIENT', 'INPATIENT', 'BOTH', 'OTHER'];

/** Parts of Karuna a plan can include. */
export type PlanModule = 'APPOINTMENTS' | 'FRONT_DESK' | 'BILLING' | 'CLINICAL_RECORDS' | 'PHARMACY' | 'LAB' | 'REPORTS' | 'REMINDERS';
export const PLAN_MODULES: readonly PlanModule[] = ['APPOINTMENTS', 'FRONT_DESK', 'BILLING', 'CLINICAL_RECORDS', 'PHARMACY', 'LAB', 'REPORTS', 'REMINDERS'];

/** How often a paid subscription is billed: every 1, 3, 6 or 12 months. */
export type BillingFrequency = 'MONTHLY' | 'QUARTERLY' | 'HALF_YEARLY' | 'YEARLY';
export const BILLING_FREQUENCIES: readonly BillingFrequency[] = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'];

/** Longest free trial a plan can offer, in days. */
export const MAX_TRIAL_DAYS = 90;

/** A subscription type, e.g. Starter, with the lengths it can be bought for. */
export interface SubscriptionPlanDto {
  /** Plan id. */
  id: string;
  /** e.g. `Standard`; unique, case ignored. */
  name: string;
  /** What the plan includes, when given (at most 200 characters). */
  description?: string;
  /** Price per month, in paisa, when set. */
  monthlyPricePaisa?: MoneyPaisa;
  /** The healthcare setting the plan is for. */
  careSetting: CareSetting;
  /** What the setting is, when `careSetting` is `OTHER` (e.g. "Diagnostic centre"). */
  careSettingOther?: string;
  /** Modules included (at least one), in `PLAN_MODULES` order. */
  modules: PlanModule[];
  /** Most facilities (locations) a hospital on this plan may run; absent = unlimited. */
  facilityLimit?: number;
  /** Most licensed providers (doctors and other licensed clinicians) it may have; absent = unlimited. */
  providerLimit?: number;
  /** Free trial before the paid period, in days (1 to `MAX_TRIAL_DAYS`); absent = no trial. */
  trialDays?: number;
  /** Lengths it can be chosen for, in months, ascending; each one of `PLAN_DURATIONS`. */
  durations: number[];
  /** Inactive (deactivated) plans stay on the hospitals that hold them but cannot be chosen any more. */
  active: boolean;
  /** Shown to the public on "Become our partner" and its plans page (only while the plan is active). */
  showOnPartnerPage: boolean;
  /** Hospitals whose current subscription is this plan. */
  hospitalCount: number;
  /** Last change. */
  updatedAt: IsoInstant;
}

/** A plan as the public partner pages show it. */
export interface PublicPlanDto extends Omit<SubscriptionPlanDto, 'active' | 'showOnPartnerPage' | 'hospitalCount' | 'updatedAt'> {}

/** Creates or edits a plan. */
export interface SaveSubscriptionPlanRequest {
  /** Plan name (required, at most 60 characters, unique). */
  name: string;
  /** What the plan includes (optional). */
  description?: string;
  /** Price per month in paisa, a whole number, 0 or more (optional). */
  monthlyPricePaisa?: MoneyPaisa;
  /** Healthcare setting (required); `careSettingOther` describes `OTHER` (required then, at most 60 characters). */
  careSetting: CareSetting;
  careSettingOther?: string;
  /** Modules included (at least one). */
  modules: PlanModule[];
  /** Facility limit, a whole number of 1 or more; left out = unlimited. */
  facilityLimit?: number;
  /** Licensed provider limit, a whole number of 1 or more; left out = unlimited. */
  providerLimit?: number;
  /** Free trial in days (1 to 90); left out = no trial. */
  trialDays?: number;
  /** Lengths it can be chosen for, in months (at least one, each one of `PLAN_DURATIONS`). */
  durations: number[];
  /** Show the plan on the public partner pages; left out, a new plan is hidden and an edited one keeps its setting. */
  showOnPartnerPage?: boolean;
}

/**
 * A hospital's subscription choice: either the plan's free trial (its length is the plan's `trialDays`; nothing paid
 * follows on its own) or a paid subscription for one of the plan's lengths.
 */
export interface ChooseSubscriptionRequest {
  /** An active plan. */
  planId: string;
  /** True: the plan's free trial (only when the plan offers one, and only for a hospital that has never had a subscription). */
  trial?: boolean;
  /** Paid only: one of the plan's `durations`. */
  months?: number;
  /** Paid only (required then): how often it is billed; must divide `months` evenly (e.g. 3 months: monthly or quarterly). */
  billingFrequency?: BillingFrequency;
  /** First day (Nepal date, `YYYY-MM-DD`), from a year ago to a year ahead; defaults to today. */
  startsOn?: IsoDate;
}

/** A hospital's current subscription: a free trial or a paid period. */
export interface HospitalSubscriptionDto {
  planId: string;
  /** The plan's name when it was chosen. */
  planName: string;
  /** True for a free trial: no paid subscription follows on its own; the platform admin changes it to a paid one. */
  trial: boolean;
  /** Trial only: its length in days (the plan's `trialDays` when chosen). */
  trialDays?: number;
  /** Paid only: length in months. */
  months?: number;
  /** Paid only: how often it is billed. */
  billingFrequency?: BillingFrequency;
  /** First day (Nepal date). */
  startsOn: IsoDate;
  /** Last day (Nepal date): a trial's `trialDays`-th day, or the day before the same date `months` later. */
  endsOn: IsoDate;
}
