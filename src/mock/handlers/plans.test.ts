import { beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../api/client';
import { loadDb } from '../db';
import { errorOf, loginAs, setupMock } from '../testing';

beforeEach(setupMock);

const BASE = { careSetting: 'OUTPATIENT' as const, modules: ['APPOINTMENTS' as const] };

describe('subscription plans', () => {
  it('lists the demo plans with how many hospitals hold each', async () => {
    await loginAs('platform');
    const plans = await api.plans.list();
    expect(plans.map((p) => [p.name, p.durations])).toEqual([['Starter', [1, 3, 6, 12]], ['Standard', [3, 6, 12, 24]], ['Enterprise', [12, 24, 36]]]);
    const hospitals = loadDb().hospitals;
    for (const p of plans) expect(p.hospitalCount).toBe(hospitals.filter((h) => h.subscription?.planId === p.id).length);
    expect(plans.reduce((n, p) => n + p.hospitalCount, 0)).toBe(hospitals.length);
  });

  it('creates and edits a plan; checks name, price and lengths', async () => {
    await loginAs('platform');
    const bad = await errorOf(() => api.plans.create({ ...BASE, name: 'standard', monthlyPricePaisa: -1, durations: [5] }));
    expect(bad.fieldErrors).toEqual({ name: 'Another plan already has this name', monthlyPricePaisa: 'Enter a whole amount, 0 or more', durations: 'Lengths can be 1, 3, 6, 12, 24, 36 months' });
    expect((await errorOf(() => api.plans.create({ ...BASE, name: 'Clinic', durations: [] }))).fieldErrors).toEqual({ durations: 'Choose at least one length' });
    const made = await api.plans.create({ ...BASE, name: ' Clinic  plus ', description: 'Two rooms', monthlyPricePaisa: 700000, durations: [12, 6, 6] });
    expect(made).toMatchObject({ name: 'Clinic plus', durations: [6, 12], active: true, hospitalCount: 0 });
    const edited = await api.plans.update({ planId: made.id }, { ...BASE, name: 'Clinic plus', durations: [6] });
    expect(edited).toMatchObject({ active: true, durations: [6] });
    expect(edited.description).toBeUndefined();
    expect(loadDb().auditLogs.filter((a) => a.entity === 'SubscriptionPlan').map((a) => a.action)).toEqual(['CREATE', 'UPDATE']);
  });

  it('deactivates a plan only with the admin\'s own password; it can be activated again', async () => {
    await loginAs('platform');
    expect((await errorOf(() => api.plans.deactivate({ planId: 'plan-standard' }, { password: 'nope' }))).fieldErrors).toEqual({ password: 'Wrong password' });
    const off = await api.plans.deactivate({ planId: 'plan-standard' }, { password: 'demo123' });
    expect(off.active).toBe(false);
    // inactive plans go last, and hospitals keep the plan
    expect((await api.plans.list()).at(-1)!.id).toBe('plan-standard');
    expect(off.hospitalCount).toBeGreaterThan(0);
    // editing does not switch it back on
    expect((await api.plans.update({ planId: off.id }, off)).active).toBe(false);
    expect((await api.plans.activate({ planId: off.id })).active).toBe(true);
    expect((await errorOf(() => api.plans.activate({ planId: off.id }))).fieldErrors?.active).toBe('The plan is already active');
  });

  it('checks setting, modules, limits and trial', async () => {
    await loginAs('platform');
    const bad = await errorOf(() => api.plans.create({ name: 'Odd', durations: [12], careSetting: 'OTHER', modules: [], facilityLimit: 0, providerLimit: 2.5, trialDays: 120 }));
    expect(bad.fieldErrors).toEqual({
      careSettingOther: 'Describe the setting', modules: 'Choose at least one module', facilityLimit: 'Enter a whole number of 1 or more, or leave it empty for no limit',
      providerLimit: 'Enter a whole number of 1 or more, or leave it empty for no limit', trialDays: 'Enter 1 to 90 days',
    });
    const made = await api.plans.create({ name: 'Diagnostics', durations: [12], careSetting: 'OTHER', careSettingOther: 'Diagnostic centre', modules: ['REPORTS', 'LAB'], facilityLimit: 2, trialDays: 7 });
    expect(made).toMatchObject({ careSetting: 'OTHER', careSettingOther: 'Diagnostic centre', modules: ['LAB', 'REPORTS'], facilityLimit: 2, trialDays: 7 });
    expect(made.providerLimit).toBeUndefined();
    // a non-OTHER setting drops the description
    expect((await api.plans.update({ planId: made.id }, { ...made, careSetting: 'INPATIENT' })).careSettingOther).toBeUndefined();
  });

  it('deletes only plans no hospital holds', async () => {
    await loginAs('platform');
    expect((await errorOf(() => api.plans.remove({ planId: 'plan-standard' }))).fieldErrors).toEqual({ planId: 'Hospitals hold this plan; deactivate it instead' });
    const made = await api.plans.create({ ...BASE, name: 'Trial', durations: [1] });
    await api.plans.remove({ planId: made.id });
    expect((await api.plans.list()).some((p) => p.id === made.id)).toBe(false);
  });

  it('shows the public only active plans marked for the partner page', async () => {
    await loginAs('platform');
    const made = await api.plans.create({ ...BASE, name: 'Lite', monthlyPricePaisa: 100000, durations: [1] });
    expect(made.showOnPartnerPage).toBe(false);
    const names = async () => (await api.plans.listPublic()).map((p) => p.name);
    expect(await names()).toEqual(['Starter', 'Standard', 'Enterprise']);
    await api.plans.update({ planId: made.id }, { ...made, showOnPartnerPage: true });
    // an edit that leaves the setting out keeps it
    const { showOnPartnerPage: _s, ...rest } = made;
    expect((await api.plans.update({ planId: made.id }, rest)).showOnPartnerPage).toBe(true);
    await api.plans.deactivate({ planId: 'plan-standard' }, { password: 'demo123' });
    await api.auth.logout();
    expect(await names()).toEqual(['Lite', 'Starter', 'Enterprise']);
    const [lite] = await api.plans.listPublic();
    for (const k of ['active', 'hospitalCount', 'showOnPartnerPage', 'updatedAt']) expect(lite).not.toHaveProperty(k);
  });

  it('is for the platform admin only', async () => {
    await loginAs('ktm.admin');
    expect((await errorOf(() => api.plans.list())).status).toBe(403);
  });
});
