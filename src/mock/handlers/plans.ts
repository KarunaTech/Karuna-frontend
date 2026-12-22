// Mock handlers: subscription plans (the platform admin's catalogue) and choosing one for a hospital.
import { CARE_SETTINGS, MAX_TRIAL_DAYS, PLAN_DURATIONS, PLAN_MODULES, type CareSetting } from '../../dto';
import { confirmPassword } from '../confirm';
import type { ConfirmPasswordRequest, ChooseSubscriptionRequest, HospitalSubscriptionDto, OkDto, PublicPlanDto, SaveSubscriptionPlanRequest, SubscriptionPlanDto } from '../../dto';
import { addDaysIso, addMonths, billingOptions, isIsoDate, subscriptionEnd } from '../../lib/subscription';
import { nptToday } from '../../lib/time';
import { audit } from '../audit';
import { defineHandler, fail, invalid } from '../ctx';
import type { MockCtx } from '../ctx';
import { uid, type MockDb } from '../db';
import type { MockPlan } from '../seed/plans';

const text = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

function toDto(db: MockDb, p: MockPlan): SubscriptionPlanDto {
  return { ...p, hospitalCount: db.hospitals.filter((h) => h.subscription?.planId === p.id).length };
}

/** Active plans first, then by price (unpriced last), then by name. */
function list(db: MockDb): SubscriptionPlanDto[] {
  const price = (p: MockPlan) => p.monthlyPricePaisa ?? Number.MAX_SAFE_INTEGER;
  return [...db.subscriptionPlans]
    .sort((a, b) => Number(b.active) - Number(a.active) || price(a) - price(b) || a.name.localeCompare(b.name))
    .map((p) => toDto(db, p));
}

/** What the public partner pages show: active plans marked for it, cheapest first, without internal details. */
function listPublic(db: MockDb): PublicPlanDto[] {
  return list(db).filter((p) => p.active && p.showOnPartnerPage)
    .map(({ active: _a, showOnPartnerPage: _s, hospitalCount: _h, updatedAt: _u, ...plan }) => plan);
}

function save(ctx: MockCtx, planId: string | undefined, body: SaveSubscriptionPlanRequest): SubscriptionPlanDto {
  const existing = planId ? ctx.db.subscriptionPlans.find((p) => p.id === planId) : undefined;
  if (planId && !existing) fail(404, 'NOT_FOUND', 'No such plan');
  const errors: Record<string, string> = {};
  const name = text(body?.name);
  if (!name) errors.name = 'This field is required';
  else if (name.length > 60) errors.name = 'Use at most 60 characters';
  else if (ctx.db.subscriptionPlans.some((p) => p.id !== planId && p.name.toLowerCase() === name.toLowerCase())) errors.name = 'Another plan already has this name';
  const description = text(body?.description);
  if (description.length > 200) errors.description = 'Use at most 200 characters';
  const price = body?.monthlyPricePaisa;
  if (price !== undefined && price !== null && (!Number.isInteger(price) || price < 0)) errors.monthlyPricePaisa = 'Enter a whole amount, 0 or more';
  const durations = [...new Set(Array.isArray(body?.durations) ? body.durations : [])].sort((a, b) => a - b);
  if (!durations.length) errors.durations = 'Choose at least one length';
  else if (durations.some((m) => !PLAN_DURATIONS.includes(m as never))) errors.durations = `Lengths can be ${PLAN_DURATIONS.join(', ')} months`;
  const careSetting = body?.careSetting as CareSetting;
  if (!CARE_SETTINGS.includes(careSetting)) errors.careSetting = 'Choose the healthcare setting';
  const careSettingOther = text(body?.careSettingOther);
  if (careSetting === 'OTHER' && !careSettingOther) errors.careSettingOther = 'Describe the setting';
  else if (careSettingOther.length > 60) errors.careSettingOther = 'Use at most 60 characters';
  const picked = new Set(Array.isArray(body?.modules) ? body.modules : []);
  const modules = PLAN_MODULES.filter((m) => picked.has(m));
  if (!modules.length) errors.modules = 'Choose at least one module';
  else if (picked.size !== modules.length) errors.modules = 'Unknown module';
  const limit = (key: 'facilityLimit' | 'providerLimit') => {
    const v = body?.[key];
    if (v === undefined || v === null) return undefined;
    if (!Number.isInteger(v) || v < 1) errors[key] = 'Enter a whole number of 1 or more, or leave it empty for no limit';
    return v;
  };
  const facilityLimit = limit('facilityLimit');
  const providerLimit = limit('providerLimit');
  const trialDays = body?.trialDays;
  if (trialDays !== undefined && trialDays !== null && (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > MAX_TRIAL_DAYS)) {
    errors.trialDays = `Enter 1 to ${MAX_TRIAL_DAYS} days`;
  }
  if (Object.keys(errors).length) invalid(errors);

  // New plans start active; switching a plan off or on has its own endpoints.
  const plan: MockPlan = { id: existing?.id ?? uid('plan'), name, durations, careSetting, modules, active: existing?.active ?? true,
    showOnPartnerPage: typeof body.showOnPartnerPage === 'boolean' ? body.showOnPartnerPage : existing?.showOnPartnerPage ?? false, updatedAt: ctx.now().toISOString() };
  if (description) plan.description = description;
  if (price !== undefined && price !== null) plan.monthlyPricePaisa = price;
  if (careSetting === 'OTHER') plan.careSettingOther = careSettingOther;
  if (facilityLimit !== undefined) plan.facilityLimit = facilityLimit;
  if (providerLimit !== undefined) plan.providerLimit = providerLimit;
  if (typeof trialDays === 'number') plan.trialDays = trialDays;
  if (existing) ctx.db.subscriptionPlans[ctx.db.subscriptionPlans.indexOf(existing)] = plan;
  else ctx.db.subscriptionPlans.push(plan);
  audit(ctx, existing ? 'UPDATE' : 'CREATE', 'SubscriptionPlan', plan.id);
  return toDto(ctx.db, plan);
}

function remove(ctx: MockCtx, planId: string): OkDto {
  const i = ctx.db.subscriptionPlans.findIndex((p) => p.id === planId);
  if (i < 0) fail(404, 'NOT_FOUND', 'No such plan');
  if (ctx.db.hospitals.some((h) => h.subscription?.planId === planId)) invalid({ planId: 'Hospitals hold this plan; deactivate it instead' });
  ctx.db.subscriptionPlans.splice(i, 1);
  audit(ctx, 'DELETE', 'SubscriptionPlan', planId);
  return { ok: true };
}

/** Switches a plan on or off; switching it off needs the caller's password. Hospitals keep the plan they hold. */
function setActive(ctx: MockCtx, planId: string, active: boolean, body?: ConfirmPasswordRequest): SubscriptionPlanDto {
  const plan = ctx.db.subscriptionPlans.find((p) => p.id === planId);
  if (!plan) fail(404, 'NOT_FOUND', 'No such plan');
  if (plan!.active === active) invalid({ active: active ? 'The plan is already active' : 'The plan is already inactive' });
  if (!active) confirmPassword(ctx, body);
  plan!.active = active;
  plan!.updatedAt = ctx.now().toISOString();
  audit(ctx, active ? 'ACTIVATE' : 'DEACTIVATE', 'SubscriptionPlan', plan!.id);
  return toDto(ctx.db, plan!);
}

/**
 * Checks a subscription choice (errors under `subscription.planId`, `.months`, `.billingFrequency`, `.startsOn`, `.trial`) and returns the
 * subscription it gives from `startsOn` (today when left out): the plan's free trial, or a paid period of `months`.
 * `current` is the hospital's present subscription: its plan may still be chosen after it was deactivated, and a
 * hospital that has had a subscription cannot start a free trial again.
 */
export function checkSubscription(ctx: MockCtx, raw: ChooseSubscriptionRequest | undefined, errors: Record<string, string>, current?: HospitalSubscriptionDto): HospitalSubscriptionDto | undefined {
  const plan = ctx.db.subscriptionPlans.find((p) => p.id === raw?.planId);
  if (!plan || (!plan.active && plan.id !== current?.planId)) {
    errors['subscription.planId'] = raw?.planId ? 'Choose an active plan' : 'Choose a subscription plan';
    return undefined;
  }
  const trial = raw?.trial === true;
  const months = Number(raw?.months);
  if (trial) {
    if (!plan.trialDays) errors['subscription.trial'] = `${plan.name} has no free trial`;
    else if (current) errors['subscription.trial'] = 'A free trial is only for a hospital\'s first subscription';
  } else if (!plan.durations.includes(months)) {
    errors['subscription.months'] = `${plan.name} is offered for ${plan.durations.join(', ')} months`;
  }
  const billingFrequency = raw?.billingFrequency;
  if (!trial && !errors['subscription.months'] && !(billingFrequency && billingOptions(months).includes(billingFrequency))) {
    errors['subscription.billingFrequency'] = billingFrequency ? 'Choose a billing frequency that fits the length' : 'Choose the billing frequency';
  }
  const today = nptToday(ctx.now());
  const startsOn = text(raw?.startsOn) || today;
  if (!isIsoDate(startsOn)) errors['subscription.startsOn'] = 'Enter a date such as 2027-01-15';
  else if (startsOn < addMonths(today, -12) || startsOn > addMonths(today, 12)) errors['subscription.startsOn'] = 'Choose a start within a year of today';
  if (errors['subscription.trial'] || errors['subscription.months'] || errors['subscription.billingFrequency'] || errors['subscription.startsOn']) return undefined;
  return trial
    ? { planId: plan.id, planName: plan.name, trial: true, trialDays: plan.trialDays, startsOn, endsOn: addDaysIso(startsOn, plan.trialDays! - 1) }
    : { planId: plan.id, planName: plan.name, trial: false, months, billingFrequency, startsOn, endsOn: subscriptionEnd(startsOn, months) };
}

/** The default plan of an approval that names none: the active plan named like the one asked for, else the first, paid for 12 months where offered and billed monthly, from today. */
export function defaultSubscription(db: MockDb, asked?: string): ChooseSubscriptionRequest | undefined {
  const active = list(db).filter((p) => p.active);
  const plan = active.find((p) => p.name.toLowerCase() === asked?.toLowerCase()) ?? active[0];
  return plan && { planId: plan.id, months: plan.durations.includes(12) ? 12 : plan.durations[0], billingFrequency: 'MONTHLY' };
}

export const planHandlers = {
  'plans.list': defineHandler((ctx) => list(ctx.db)),
  'plans.listPublic': defineHandler((ctx) => listPublic(ctx.db)),
  'plans.create': defineHandler((ctx, req) => save(ctx, undefined, req.body as SaveSubscriptionPlanRequest)),
  'plans.update': defineHandler((ctx, req) => save(ctx, req.params.planId, req.body as SaveSubscriptionPlanRequest)),
  'plans.remove': defineHandler((ctx, req) => remove(ctx, req.params.planId)),
  'plans.activate': defineHandler((ctx, req) => setActive(ctx, req.params.planId, true)),
  'plans.deactivate': defineHandler((ctx, req) => setActive(ctx, req.params.planId, false, req.body as ConfirmPasswordRequest)),
};
