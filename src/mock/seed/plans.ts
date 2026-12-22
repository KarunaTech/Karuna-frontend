// Demo subscription plans and the subscription each demo hospital holds.
import { PLAN_MODULES, type BillingFrequency, type HospitalSubscriptionDto, type SubscriptionPlanDto } from '../../dto';
import { subscriptionEnd, subscriptionStart } from '../../lib/subscription';
import { addDaysNpt, nptToday } from '../../lib/time';

/** Stored plans; `hospitalCount` is worked out when they are read. */
export type MockPlan = Omit<SubscriptionPlanDto, 'hospitalCount'>;

export function buildPlans(now: Date): MockPlan[] {
  const at = now.toISOString();
  return [
    {
      id: 'plan-starter', name: 'Starter', description: 'One facility and a small team of providers.', monthlyPricePaisa: 500000, durations: [1, 3, 6, 12],
      careSetting: 'OUTPATIENT', modules: ['APPOINTMENTS', 'FRONT_DESK', 'BILLING', 'REMINDERS'], facilityLimit: 1, providerLimit: 5, trialDays: 14, active: true, showOnPartnerPage: true, updatedAt: at,
    },
    {
      id: 'plan-standard', name: 'Standard', description: 'One facility with several departments, desks and a pharmacy.', monthlyPricePaisa: 1200000, durations: [3, 6, 12, 24],
      careSetting: 'BOTH', modules: ['APPOINTMENTS', 'FRONT_DESK', 'BILLING', 'CLINICAL_RECORDS', 'PHARMACY', 'LAB', 'REPORTS', 'REMINDERS'], facilityLimit: 1, providerLimit: 30, trialDays: 30, active: true, showOnPartnerPage: true, updatedAt: at,
    },
    {
      id: 'plan-enterprise', name: 'Enterprise', description: 'Several facilities, an onboarding manager and priority support.', monthlyPricePaisa: 2500000, durations: [12, 24, 36],
      careSetting: 'BOTH', modules: [...PLAN_MODULES], active: true, showOnPartnerPage: true, updatedAt: at,
    },
  ];
}

/** Plan, length and days left of each demo hospital: a spread from expired to most of a year; Butwal is on a free trial. */
const DEMO: Record<string, { planId: string; months: number; daysLeft: number; trial?: boolean; billing?: BillingFrequency }> = {
  KTM: { planId: 'plan-enterprise', months: 12, daysLeft: 300, billing: 'YEARLY' },
  LTP: { planId: 'plan-standard', months: 12, daysLeft: 45, billing: 'QUARTERLY' },
  PKR: { planId: 'plan-starter', months: 6, daysLeft: 12 },
  BRT: { planId: 'plan-enterprise', months: 24, daysLeft: 180, billing: 'HALF_YEARLY' },
  CTW: { planId: 'plan-standard', months: 6, daysLeft: -6 },
  BTL: { planId: 'plan-starter', months: 0, daysLeft: 9, trial: true },
};

/** A demo hospital's subscription; any other code gets Standard, paid for 12 months from today. */
export function seedSubscription(code: string, plans: MockPlan[], now: Date): HospitalSubscriptionDto {
  const d = DEMO[code];
  if (!d) {
    const plan = plans.find((p) => p.id === 'plan-standard') ?? plans[0];
    const startsOn = nptToday(now);
    return { planId: plan.id, planName: plan.name, trial: false, months: 12, billingFrequency: 'MONTHLY', startsOn, endsOn: subscriptionEnd(startsOn, 12) };
  }
  const plan = plans.find((p) => p.id === d.planId) ?? plans[0];
  const endsOn = addDaysNpt(nptToday(now), d.daysLeft);
  if (d.trial && plan.trialDays) {
    return { planId: plan.id, planName: plan.name, trial: true, trialDays: plan.trialDays, startsOn: addDaysNpt(endsOn, 1 - plan.trialDays), endsOn };
  }
  const months = d.months || 12;
  return { planId: plan.id, planName: plan.name, trial: false, months, billingFrequency: d.billing ?? 'MONTHLY', startsOn: subscriptionStart(endsOn, months), endsOn };
}
