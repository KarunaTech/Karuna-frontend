// Browser smoke test: node scripts/smoke.mjs (dev server must be running; SMOKE_URL overrides http://localhost:3000).
// Fails on any page error or console error.
import { chromium } from 'playwright-core';
import { en } from '../src/i18n/en.ts';

const BASE = (process.env.SMOKE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const problems = [];

const SHOTS = process.env.SMOKE_SHOTS; // directory for 1360 px and 390 px screenshots

async function shots(page, name) {
  if (!SHOTS) return;
  for (const [label, width, height] of [['1360', 1360, 900], ['390', 390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    // Scroll through the page so scroll-reveal sections are visible in the full-page capture.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 120));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `${SHOTS}/${name}-${label}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
}

function watch(page) {
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // On static hosting (SMOKE_STATIC=1, e.g. the GitHub Pages build) an address with an id is first answered by the
    // 404 page, which then opens the right page: the browser logs that 404, which is expected there.
    if (process.env.SMOKE_STATIC && /status of 404/.test(m.text())) return;
    if (m.type() === 'error') problems.push(`console.error: ${m.text()}`);
  });
}

/** `who` is an email, or a seed handle such as `ktm.admin` (= ktm.admin@karuna.test). */
// A URL glob such as "any path ending in /reception" that also matches the trailing-slash form of the static GitHub Pages build.
const at = (glob) => new RegExp(`^${glob.split('**').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}/?(\\?.*)?$`);

async function staffLogin(page, who) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name=email]', who.includes('@') ? who : `${who}@karuna.test`);
  await page.fill('input[name=password]', 'demo123');
  await page.click('#login-form button[type=submit]');
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let failed = false;
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  watch(page);

  // 1. Staff login lands on the reception home.
  await staffLogin(page, 'ktm.desk1');
  await page.waitForURL(at('**/reception'), { timeout: 30000 });
  console.log('ok: ktm.desk1 -> /reception');

  // 2. Same context (same mock DB), device id lost: the device is no longer registered.
  await page.click('#logout');
  await page.waitForURL(at('**/login'));
  await page.evaluate(() => localStorage.removeItem('karun_device_id'));
  await page.reload();
  await staffLogin(page, 'ktm.desk1');
  await page.getByText(en['errors.DEVICE_NOT_REGISTERED']).waitFor({ timeout: 15000 });
  console.log('ok: unregistered device refused');

  // 3. Patient OTP login lands on /patient.
  await page.goto(`${BASE}/patient/login`);
  await page.fill('input[name=phone]', '9841100001');
  await page.click('#otp-request button[type=submit]');
  await page.fill('input[name=otp]', '123456');
  await page.click('#otp-verify button[type=submit]');
  await page.waitForURL(at('**/patient'), { timeout: 30000 });
  console.log('ok: patient -> /patient');

  // 3b. A wrong code gets its own message; a brand new number then completes the profile step and continues.
  await page.click('#logout');
  await page.goto(`${BASE}/patient/login?next=${encodeURIComponent('/patient/records')}`);
  await page.fill('input[name=phone]', '9800000555');
  await page.click('#otp-request button[type=submit]');
  await page.fill('input[name=otp]', '000000');
  await page.click('#otp-verify button[type=submit]');
  await page.getByText(en['login.otpWrong']).waitFor({ timeout: 15000 });
  await page.fill('input[name=otp]', '123456');
  await page.click('#otp-verify button[type=submit]');
  await page.locator('#patient-profile').waitFor({ timeout: 15000 });
  await page.fill('#patient-profile input[name=name]', 'Smoke Newcomer');
  await page.click('#patient-profile button[type=submit]');
  await page.waitForURL(at('**/patient/records'), { timeout: 30000 });
  await page.getByText('Smoke Newcomer').first().waitFor({ timeout: 15000 });
  console.log('ok: new patient completes the profile step and returns to next');

  // 4. "Reset demo data" reseeds and registers the current device again.
  await page.click('#logout');
  await page.goto(`${BASE}/login`);
  await page.click('#reset-demo');
  await page.waitForLoadState('load');
  await staffLogin(page, 'ktm.desk1');
  await page.waitForURL(at('**/reception'), { timeout: 30000 });
  console.log('ok: reset demo data re-registers device');
  // 5. The public pages load without page or console errors.
  await page.click('#logout');
  for (const path of ['/', '/doctors', '/hospitals', '/book']) {
    await page.goto(`${BASE}${path}`);
    await page.waitForSelector('#app *', { timeout: 15000 });
    if (path === '/') {
      await page.waitForTimeout(1500);
      await shots(page, 'home');
    }
  }
  console.log('ok: public pages load');

  // 6. Search "heart" lists approved doctors only; pending and rejected profiles never show.
  await page.goto(`${BASE}/doctors`);
  await page.fill('#f-q', 'heart');
  await page.click('#finder button[type=submit]');
  await page.locator('#f-results .doc-result').first().waitFor({ timeout: 15000 });
  const heart = await page.locator('#f-results').innerText();
  if (!heart.includes('Rajesh Shrestha')) throw new Error('heart search misses Dr. Rajesh Shrestha');
  await page.fill('#f-q', '');
  await page.click('#finder button[type=submit]');
  await page.locator('#f-results .doc-result').nth(3).waitFor({ timeout: 15000 });
  const everyone = await page.locator('#f-results').innerText();
  for (const hidden of ['Binod Khadka', 'Gita Neupane']) {
    if (everyone.includes(hidden)) throw new Error(`unapproved doctor listed: ${hidden}`);
  }
  console.log('ok: search lists approved doctors only');

  // 7. Full booking with eSewa; the login interruption keeps the chosen slot.
  await page.goto(`${BASE}/book`);
  await page.locator('#h-list .card-click').first().click();
  await page.locator('#doc-list .doc-card:not([disabled])').first().click();
  await page.locator('#picker .slot:not([disabled])').first().click();
  await page.click('#to-details');
  await page.waitForURL(at('**/patient/login**'), { timeout: 15000 });
  await page.fill('input[name=phone]', '9841100001');
  await page.click('#otp-request button[type=submit]');
  await page.fill('input[name=otp]', '123456');
  await page.click('#otp-verify button[type=submit]');
  await page.waitForURL(at('**/book**'), { timeout: 30000 });
  await page.locator('#picker .slot.selected').waitFor({ timeout: 15000 });
  await shots(page, 'booking-slot');
  await page.click('#to-details');
  await page.locator('#hold-countdown').waitFor({ timeout: 15000 });
  const clock = await page.locator('#hold-countdown').innerText();
  if (!/5:00|4:5\d/.test(clock)) throw new Error(`hold countdown should start near 5:00, saw: ${clock}`);
  if ((await page.locator('input[name=method][value=CASH]').count()) !== 0) throw new Error('cash offered online');
  await page.locator('input[name=method][value=ESEWA]').check();
  await shots(page, 'booking-pay');
  await page.click('#confirm-booking');
  await page.locator('.slip').waitFor({ timeout: 15000 });
  if (!(await page.locator('.slip').innerText()).includes('NPR')) throw new Error('slip shows no fee');
  await shots(page, 'slip');
  console.log('ok: eSewa booking lands on the slip');

  // 8. Cancel shows the refund preview before confirming.
  await page.goto(`${BASE}/patient`);
  await page.locator('.appt-card [data-cancel]').first().click();
  await page.locator('#cancel-preview').waitFor({ timeout: 15000 });
  await page.locator('#cancel-preview').getByText('NPR').first().waitFor({ timeout: 15000 });
  await page.locator('#cancel-preview').getByRole('button', { name: en['appt.confirmCancel'] }).waitFor();
  console.log('ok: cancel shows refund preview');

  // 9. Records page shows a seeded past visit.
  await page.goto(`${BASE}/patient/records`);
  await page.getByText('Angina pectoris').first().waitFor({ timeout: 15000 });
  console.log('ok: records show a past visit');

  // 10. A hold that runs out (time fast-forwarded in the page) shows the message and returns to the slots.
  await page.goto(`${BASE}/book`);
  await page.locator('#h-list .card-click').first().click();
  await page.locator('#doc-list .doc-card:not([disabled])').first().click();
  await page.locator('#picker .slot:not([disabled])').first().click();
  await page.click('#to-details');
  await page.locator('#hold-countdown').waitFor({ timeout: 15000 });
  await page.evaluate(() => { globalThis.__karunNow = () => new Date(Date.now() + 6 * 60000); });
  await page.getByText(en['booking.holdExpired']).waitFor({ timeout: 15000 });
  await page.locator('#picker').waitFor({ timeout: 15000 });
  await page.evaluate(() => { globalThis.__karunNow = undefined; });
  console.log('ok: expired hold returns to the slot step');

  // Email (the login) and a full address are required for every new staff login.
  const fillStaffContact = async (pg, email) => {
    await pg.fill('#staff-form input[name=email]', email);
    await pg.fill('#staff-form input[name="address.state"]', 'Bagmati Province');
    await pg.fill('#staff-form input[name="address.district"]', 'Kathmandu');
    await pg.fill('#staff-form input[name="address.city"]', 'Kathmandu');
    await pg.fill('#staff-form input[name="address.street"]', 'Ward 2');
  };

  // ---- Task 11: platform and client admin portals. Each scenario starts from fresh demo data. ----
  const freshDemo = async (pg) => {
    await pg.goto(`${BASE}/login`);
    await pg.evaluate(() => sessionStorage.clear());
    await pg.reload();
    await pg.click('#reset-demo');
    await pg.waitForLoadState('load');
  };

  // 11. The PKR client admin approves the seeded pending doctor; Reject needs a note; the doctor then appears in patient search.
    await freshDemo(page);
  await staffLogin(page, 'platform');
  await page.waitForURL(at('**/platform'), { timeout: 30000 });
  // 11-. The platform admin lists every doctor, opens one profile and edits it (a specialty change needs no re-approval).
  await page.click('a[href$="/platform/doctors"], a[href$="/platform/doctors/"]');
  await page.fill('#doctor-search', '7421');
  const shrestha = page.locator('[data-doctor-row="dp-shrestha"]');
  await shrestha.waitFor({ timeout: 15000 });
  await shrestha.locator('td').nth(3).click();
  await page.waitForURL(at('**/platform/doctors/dp-shrestha'), { timeout: 15000 });
  await page.locator('#doctor-profile [data-license]', { hasText: '7421' }).waitFor({ timeout: 15000 });
  await page.locator('#doctor-approvals').getByText('Bagmati Valley Hospital').waitFor({ timeout: 15000 });
  await page.locator('#doctor-assignments').getByText('Cardiology').waitFor({ timeout: 15000 });
  await page.click('#edit-doctor');
  await page.fill('#profile-form input[name=specialty]', 'Heart specialist');
  await page.click('#profile-save');
  await page.locator('#doctor-profile').getByText('Heart specialist').first().waitFor({ timeout: 15000 });
  await shots(page, 'platform-doctor');
  console.log('ok: platform lists doctors, opens a full profile and edits it');
  await page.click('a[href$="/platform"], a[href$="/platform/"]');
  // 11a. The new-hospital form asks for a full address, two contacts and the client admin's email; a blank email is refused.
  await page.click('#new-hospital');
  const hf = (name, value) => page.fill(`#hospital-form input[name="${name}"]`, value);
  await hf('code', 'DHN');
  await hf('legalName', 'Dhangadhi Smoke Hospital Pvt. Ltd.');
  await hf('name', 'Dhangadhi Smoke Hospital');
  await hf('phone', '021-123456');
  await page.selectOption('#hospital-form select[name=type]', 'GENERAL');
  await page.selectOption('#hospital-form select[name=ownershipType]', 'PRIVATE');
  // Registration and licensing are left to the client admin (Settings).
  if (await page.locator('#hospital-form [data-org=registration]').count()) throw new Error('registration fields should not be on the platform form');
  await hf('address.state', 'Sudurpashchim Province');
  await hf('address.district', 'Kailali');
  await hf('address.city', 'Dhangadhi');
  // Time zone preselected from Nepal's settings; business email optional.
  if ((await page.inputValue('#hospital-form select[name=timeZone]')) !== 'Asia/Kathmandu') throw new Error('time zone should default to Asia/Kathmandu');
  await hf('businessEmail', 'info@dhn.test');
  await hf('address.street', 'Main Road, Ward 7');
  await hf('primaryContact.firstName', 'Gita');
  await hf('primaryContact.lastName', 'Rai');
  await hf('primaryContact.designation', 'Hospital director');
  await hf('primaryContact.mobile', '9852000001');
  await hf('primaryContact.email', 'gita@brt.test');
  // The secondary contact fields appear only after "Add secondary contact".
  if (await page.locator('#hospital-form input[name="secondaryContact.firstName"]').count()) throw new Error('secondary contact should start hidden');
  await page.click('#add-secondary');
  await hf('secondaryContact.firstName', 'Hari');
  await hf('secondaryContact.lastName', 'Rai');
  await hf('secondaryContact.designation', 'IT administrator');
  await hf('secondaryContact.mobile', '9852000002');
  await hf('secondaryContact.email', 'hari@brt.test');
  // The subscription: Standard's free trial (its length is set by the plan), starting today.
  await page.selectOption('#hospital-form select[name="subscription.planId"]', 'plan-standard');
  await page.check('#hospital-form input[name="subscription.kind"][value=TRIAL]');
  await page.locator('#hospital-form input[name="subscription.trialDays"]').waitFor({ timeout: 15000 });
  await page.locator('#hospital-form [data-sub-runs]').waitFor({ timeout: 15000 });
  // The client admin has the same fields as the primary contact; first a login email already in use.
  for (const [k, v] of [['firstName', 'Gita'], ['lastName', 'Rai'], ['designation', 'Hospital director'], ['mobile', '9852000001'], ['email', 'ktm.admin@karuna.test']]) await hf(`admin.${k}`, v);
  await page.click('#hospital-create');
  await page.locator('#hospital-form input[name="admin.email"][aria-invalid=true]').waitFor({ timeout: 15000 });
  await hf('admin.email', 'dhn.admin@dhn.test');
  await page.click('#hospital-create');
  await page.locator('#initial-credentials').getByText('dhn.admin@dhn.test').waitFor({ timeout: 15000 });
  // New hospitals wait for the primary contact's email to be verified.
  await page.locator('#awaiting-verification').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: en['common.done'] }).click();
  // The list shows a summary row; the full details are on the hospital's own page.
  const brt = page.locator('[data-hospital="hos-dhn"]');
  await brt.getByText(en['platform.awaiting']).waitFor({ timeout: 15000 });
  for (const need of ['Dhangadhi', 'Gita Rai', '+977 9852000001']) await brt.getByText(need, { exact: false }).first().waitFor({ timeout: 15000 });
  await brt.locator('[data-days-left]').waitFor({ timeout: 15000 });
  await brt.locator('[data-sub-trial]').waitFor({ timeout: 15000 });
  await brt.locator('[data-open-hospital]').click();
  const detail = page.locator('#hospital-detail');
  for (const need of ['Main Road, Ward 7, Dhangadhi, Kailali, Sudurpashchim Province, Nepal', 'Gita Rai', 'Hari Rai', 'hari@brt.test']) await detail.getByText(need, { exact: false }).first().waitFor({ timeout: 15000 });
  await shots(page, 'platform-new-hospital');
  // After the trial the hospital decides to pay: the platform admin starts the paid subscription here.
  await detail.locator('[data-sub-type=TRIAL]').waitFor({ timeout: 15000 });
  await page.click('#change-subscription');
  if (await page.locator('#subscription-form input[name="subscription.kind"][value=TRIAL]').isEnabled()) throw new Error('a second free trial is offered');
  await page.selectOption('#subscription-form select[name="subscription.months"]', '6');
  await page.selectOption('#subscription-form select[name="subscription.billingFrequency"]', 'QUARTERLY');
  await page.click('#subscription-save');
  await detail.locator('[data-sub-type=PAID]').waitFor({ timeout: 15000 });
  // The platform admin edits the hospital: new type and name, secondary contact removed.
  await page.click('#edit-hospital');
  await page.fill('#hospital-form input[name=name]', 'Dhangadhi Smoke Clinic');
  await page.selectOption('#hospital-form select[name=type]', 'CLINIC');
  await page.click('#hospital-form [data-contact=secondary] [data-remove-contact]');
  await page.click('#hospital-create');
  await detail.getByText('Dhangadhi Smoke Clinic').first().waitFor({ timeout: 15000 });
  await detail.getByText(en['hospitalType.CLINIC'], { exact: true }).waitFor({ timeout: 15000 });
  if (await detail.getByText('Hari Rai').count()) throw new Error('removed secondary contact still shown');
  console.log('ok: platform creates a hospital (profile, registrations, full address, primary and secondary contact, admin email), inactive until verified, and edits it');
  await page.click('#logout');
  await staffLogin(page, 'pkr.admin');
  await page.waitForURL(at('**/hospital'), { timeout: 30000 });
  await page.goto(`${BASE}/hospital/doctors`);
  const pending = page.locator('[data-doctor="dp-khadka"]');
  await pending.waitFor({ timeout: 15000 });
  for (const need of ['12980', 'General Physician']) await pending.getByText(need).first().waitFor({ timeout: 15000 });
  await page.locator('#doctors-waiting').getByText('Dr. Binod Khadka').waitFor({ timeout: 15000 });
  await pending.locator('[data-reject]').click();
  await page.click('#review-submit');
  await page.getByText(en['doctors.noteRequired']).waitFor({ timeout: 5000 });
  await page.click('#review-cancel');
  await shots(page, 'hospital-doctors');
  await pending.locator('[data-approve]').click();
  await pending.locator('[data-approval="APPROVED"]').waitFor({ timeout: 15000 });
  await page.click('#logout');
  await page.goto(`${BASE}/doctors`);
  await page.fill('#f-q', 'Khadka');
  await page.click('#finder button[type=submit]');
  await page.locator('#f-results .doc-result').first().waitFor({ timeout: 15000 });
  if (!(await page.locator('#f-results').innerText()).includes('Binod Khadka')) throw new Error('approved doctor missing from search');
  console.log('ok: client admin approves the pending doctor and patients can find them');

  // 11b. The client admin can now give the approved doctor a login (the profile has an assignment at that hospital).
  await staffLogin(page, 'pkr.admin');
  await page.waitForURL(at('**/hospital'), { timeout: 30000 });
  await page.goto(`${BASE}/hospital/staff`);
  await page.click('#new-staff');
  await page.fill('#staff-form input[name=name]', 'Dr. Binod Khadka');
  await page.fill('#staff-form input[name=password]', 'demo123');
  await fillStaffContact(page, 'dr.khadka@smoke.test');
  await page.check('#staff-form input[name=position][value=DOCTOR]');
  await page.selectOption('#staff-form select[name=doctorProfileId]', 'dp-khadka');
  await page.click('#staff-save');
  await page.locator('#staff-outcome').getByText('dr.khadka@smoke.test').waitFor({ timeout: 15000 });
  await shots(page, 'hospital-staff');
  console.log('ok: client admin creates the approved doctor login');

  // 12. Platform registers a second KTM device for ktm.desk1 and blocks it: that login is refused there, platform keeps
  // working here (the platform session never uses the blocked id); unblocking lets the login through again.
  await freshDemo(page);
  const ownDevice = await page.evaluate(() => localStorage.getItem('karun_device_id'));
  const useDevice = async (id) => { await page.evaluate((v) => localStorage.setItem('karun_device_id', v), id); };
  await staffLogin(page, 'platform');
  await page.waitForURL(at('**/platform'), { timeout: 30000 });
  await page.goto(`${BASE}/platform/devices`);
  await page.click('#register-device');
  await page.fill('#register-form input[name=deviceId]', 'smoke-dev-2');
  await page.fill('#register-form input[name=label]', 'Smoke PC 2');
  await page.locator('#staff-picker input[value="usr-ktm-desk1"]').check({ timeout: 15000 });
  await page.click('#register-submit');
  const second = page.locator('[data-device="hos-ktm:smoke-dev-2"]');
  await second.waitFor({ timeout: 15000 });
  if (!(await second.innerText()).includes('Mina Rijal')) throw new Error('device table should show staff names');
  await second.locator('[data-block]').click();
  await page.click('#block-confirm');
  await second.getByText(en['device.BLOCKED']).waitFor({ timeout: 15000 });
  await shots(page, 'platform-devices');
  await page.click('#logout');
  await useDevice('smoke-dev-2');
  await staffLogin(page, 'ktm.desk1');
  await page.getByText(en['errors.DEVICE_BLOCKED']).waitFor({ timeout: 15000 });
  await useDevice(ownDevice);
  await staffLogin(page, 'platform'); // the platform admin keeps working on its own device
  await page.waitForURL(at('**/platform'), { timeout: 30000 });
  await page.goto(`${BASE}/platform/devices`);
  await page.locator('[data-device="hos-ktm:smoke-dev-2"] [data-unblock]').click();
  await page.locator('[data-device="hos-ktm:smoke-dev-2"]').getByText(en['device.ACTIVE']).waitFor({ timeout: 15000 });
  await page.click('#logout');
  await useDevice('smoke-dev-2');
  await staffLogin(page, 'ktm.desk1');
  await page.waitForURL(at('**/reception'), { timeout: 30000 });
  await useDevice(ownDevice);
  console.log('ok: blocked device refuses staff, platform keeps working, unblock restores');

  // 13. Client admin creates a brand-new login, adds it to the KTM device, appoints it head; that login lands on /department.
  await freshDemo(page);
  await staffLogin(page, 'ktm.admin');
  await page.waitForURL(at('**/hospital'), { timeout: 30000 });
  await page.goto(`${BASE}/hospital/staff`);
  await page.click('#new-staff');
  await page.fill('#staff-form input[name=name]', 'Smoke Head');
  await page.fill('#staff-form input[name=password]', 'demo123');
  await fillStaffContact(page, 'ktm.smokehead@smoke.test');
  await page.check('#staff-form input[name=position][value=PHARMACIST]');
  await page.click('#staff-save');
  await page.locator('#staff-outcome').getByText('ktm.smokehead@smoke.test').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: en['common.done'] }).click();
  await page.goto(`${BASE}/hospital/devices`);
  await page.locator('[data-edit-users]').first().click();
  await page.locator('#staff-picker label', { hasText: 'Smoke Head' }).locator('input').check({ timeout: 15000 });
  await page.click('#device-users-save');
  await page.getByText(en['devices.usersSaved']).first().waitFor({ timeout: 15000 });
  await page.goto(`${BASE}/hospital`);
  await page.locator('[data-dept="dep-ktm-peds"]').waitFor({ timeout: 15000 });
  await page.locator('#head-dep-ktm-peds option', { hasText: 'Smoke Head' }).waitFor({ state: 'attached', timeout: 15000 });
  await page.selectOption('#head-dep-ktm-peds', { label: 'Smoke Head' });
  await page.click('[data-appoint="dep-ktm-peds"]');
  await page.locator('[data-dept="dep-ktm-peds"]').getByText('Smoke Head').waitFor({ timeout: 15000 });
  await shots(page, 'hospital-departments');
  await page.click('#logout');
  await staffLogin(page, 'ktm.smokehead@smoke.test');
  await page.locator('#position-picker').waitFor({ timeout: 15000 });
  await page.locator('#position-picker').getByRole('button', { name: en['position.DEPT_HEAD'] }).click();
  await page.waitForURL(at('**/department'), { timeout: 30000 });
  const positionLabel = await page.locator('.sb-user small').innerText();
  if (positionLabel !== en['position.DEPT_HEAD']) throw new Error(`sidebar should show the chosen position, saw ${positionLabel}`);
  console.log('ok: new head lands on /department with the chosen position shown');

  // 14. Changing refundPercent changes the patient's cancel preview.
  await freshDemo(page);
  await staffLogin(page, 'ktm.admin');
  await page.waitForURL(at('**/hospital'), { timeout: 30000 });
  await page.goto(`${BASE}/hospital/settings`);
  await page.waitForFunction(() => document.querySelector('input[name=refundPercent]')?.value === '80', null, { timeout: 15000 }); // saved values loaded
  await page.fill('input[name=refundPercent]', '55');
  await page.click('#settings-save');
  await page.getByText(en['settings.saved']).first().waitFor({ timeout: 15000 });
  // The client admin keeps the registration and licensing numbers.
  await page.fill('#registrations-form input[name=yearEstablished]', '1998');
  await page.click('#registrations-save');
  await page.getByText(en['settings.registrationsSaved']).first().waitFor({ timeout: 15000 });
  await page.click('#logout');
  await page.goto(`${BASE}/patient/login`);
  await page.fill('input[name=phone]', '9841100001');
  await page.click('#otp-request button[type=submit]');
  await page.fill('input[name=otp]', '123456');
  await page.click('#otp-verify button[type=submit]');
  await page.waitForURL(at('**/patient'), { timeout: 30000 });
  await page.goto(`${BASE}/book`);
  await page.locator('#h-list .card-click', { hasText: 'Bagmati' }).first().click();
  await page.locator('#doc-list .doc-card:not([disabled])').first().click();
  await page.locator('#picker .slot:not([disabled])').first().click();
  await page.click('#to-details');
  await page.locator('input[name=method][value=ESEWA]').check();
  await page.click('#confirm-booking');
  await page.locator('.slip').waitFor({ timeout: 15000 });
  await page.goto(`${BASE}/patient`);
  await page.locator('.appt-card [data-cancel]').first().click();
  await page.locator('#cancel-preview').getByText('55%').waitFor({ timeout: 15000 });
  console.log('ok: refundPercent change shows in the cancel preview');

  // 15. Client admin pages load (desk links, staff, devices, reports).
  await page.goto(`${BASE}/login`);
  await page.evaluate(() => sessionStorage.clear());
  await page.evaluate(() => localStorage.removeItem('karun_patient_token'));
  await staffLogin(page, 'ktm.admin');
  await page.waitForURL(at('**/hospital'), { timeout: 30000 });
  await page.goto(`${BASE}/hospital/desks`);
  await page.locator('[data-desk="desk-ktm-1"] input[name=dept]').first().waitFor({ timeout: 15000 }); // links are editable here
  await shots(page, 'hospital-desks');
  await page.goto(`${BASE}/hospital/staff`);
  await page.getByText('Mina Rijal').waitFor({ timeout: 15000 });
  await page.goto(`${BASE}/hospital/devices`);
  await page.locator('[data-device]').first().waitFor({ timeout: 15000 });
  await page.goto(`${BASE}/hospital/reports`);
  await page.locator('#report-result').waitFor({ timeout: 15000 });
  await page.goto(`${BASE}/platform`);
  await page.waitForURL(at('**/hospital'), { timeout: 15000 });
  console.log('ok: client admin pages load and platform pages are closed to them');

  // ---- Task 12: department head and reception portals. A fixed Monday noon keeps Dr. Rai's ENT session open. ----
  await context.addInitScript(() => { globalThis.__karunNow = () => new Date('2026-12-07T07:00:00.000Z'); });
  const signOut = async (pg) => {
    await pg.click('#logout');
    await pg.waitForURL(at('**/login'), { timeout: 15000 });
  };
  // Receptionist books a walk-in for Ramesh Koirala with Dr. Rai (ENT) and pays `method`; ends on the slip.
  const bookWalkIn = async (pg, method) => {
    await pg.goto(`${BASE}/reception/book`);
    await pg.fill('#patient-search input[name=query]', '9841100001');
    await pg.click('#patient-find');
    await pg.locator('[data-patient]').first().click({ timeout: 15000 });
    await pg.locator('#book-dept option[value="dep-pkr-ent"]').waitFor({ state: 'attached', timeout: 15000 });
    await pg.selectOption('#book-dept', 'dep-pkr-ent');
    await pg.locator('[data-assignment="as-rai-1"]').click({ timeout: 15000 });
    await pg.locator('#picker .slot:not([disabled])').first().click({ timeout: 15000 });
    await pg.locator(`input[name=method][value=${method}]`).check();
    await pg.click('#book-confirm');
    await pg.locator('.slip').waitFor({ timeout: 15000 });
  };

  // 16. The client admin adds a doctor (new license number, approved at once) and sets fee and schedule; patients find the doctor.
  // The head of that department sees the doctor but cannot change anything.
  await freshDemo(page);
  await staffLogin(page, 'pkr.admin');
  await page.waitForURL(at('**/hospital'), { timeout: 30000 });
  await page.goto(`${BASE}/hospital/doctors`);
  await page.selectOption('#doctor-dept', 'dep-pkr-gm');
  await page.click('#new-doctor');
  await page.fill('#license-form input[name=license]', '99999');
  await page.click('#license-find');
  await page.getByText(en['doctor.licenseNotFound']).waitFor({ timeout: 15000 });
  await page.fill('#doctor-form input[name=name]', 'Dr. Smoke Test');
  await page.fill('#doctor-form input[name=qualifications]', 'MBBS');
  await page.fill('#doctor-form input[name=specialty]', 'Physician');
  await page.click('#doctor-save');
  const mine = page.locator('[data-doctor-row]', { hasText: 'Dr. Smoke Test' });
  await mine.waitFor({ timeout: 15000 });
  await mine.locator('[data-schedule]').click();
  await page.fill('#schedule-form input[name=fee]', '600');
  for (const d of ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']) await page.check(`#schedule-form input[name=day-${d}]`);
  await page.check('#schedule-form input[name=active]');
  await page.click('#schedule-save');
  await page.getByText(en['schedule.saved']).first().waitFor({ timeout: 15000 });
  await mine.locator('[data-approval="APPROVED"]').waitFor({ timeout: 15000 });
  await signOut(page);
  await staffLogin(page, 'pkr.head.gm');
  await page.waitForURL(at('**/department'), { timeout: 30000 });
  await page.locator('#overview-today [data-kpi="today-total"]').waitFor({ timeout: 15000 });
  await shots(page, 'department');
  await page.goto(`${BASE}/department/doctors`);
  await page.locator('[data-doctor-row]', { hasText: 'Dr. Smoke Test' }).waitFor({ timeout: 15000 });
  if (await page.locator('#new-doctor, [data-edit], [data-schedule]').count()) throw new Error('a department head must not be able to change doctors');
  await signOut(page);
  await page.goto(`${BASE}/doctors`);
  await page.fill('#f-q', 'Smoke');
  await page.click('#finder button[type=submit]');
  await page.locator('#f-results .doc-result').first().waitFor({ timeout: 15000 });
  if (!(await page.locator('#f-results').innerText()).includes('Dr. Smoke Test')) throw new Error('new doctor missing from patient search');
  console.log('ok: client admin adds a doctor, the head sees it read-only, patients can book them');

  // 17 + 18. A desk books a walk-in with cash and the invoice is PAID; the client admin then unlinks ENT from desk A and that desk's receptionist no longer sees ENT.
  await freshDemo(page);
  await staffLogin(page, 'pkr.desk1');
  await page.waitForURL(at('**/reception'), { timeout: 30000 });
  await bookWalkIn(page, 'CASH');
  if (!(await page.locator('.slip').innerText()).includes(en['invoice.PAID'])) throw new Error('cash walk-in slip should show a paid invoice');
  await page.goto(`${BASE}/reception/billing`);
  await page.locator('[data-invoice]', { hasText: 'Ramesh Koirala' }).getByText(en['invoice.PAID']).first().waitFor({ timeout: 15000 });
  console.log('ok: walk-in cash booking records the payment and the invoice is PAID');
  await page.goto(`${BASE}/reception`);
  await page.locator('[data-appt]', { hasText: 'Dr. Nirmala Rai' }).first().waitFor({ timeout: 15000 });
  await signOut(page);
  await staffLogin(page, 'pkr.admin');
  await page.waitForURL(at('**/hospital'), { timeout: 30000 });
  await page.goto(`${BASE}/hospital/desks`);
  const deskA = page.locator('[data-desk="desk-pkr-1"]');
  await deskA.waitFor({ timeout: 15000 });
  await deskA.locator('input[name=dept][value="dep-pkr-ent"]').uncheck();
  await deskA.locator('[data-save-desk]').click();
  await page.getByText(en['deskLinks.saved']).first().waitFor({ timeout: 15000 });
  await signOut(page);
  await staffLogin(page, 'pkr.desk1');
  await page.waitForURL(at('**/reception'), { timeout: 30000 });
  await page.locator('[data-appt]').first().waitFor({ timeout: 15000 }); // General Medicine and Pediatrics stay
  for (const ent of ['Dr. Nirmala Rai', 'Dr. Smriti Gautam']) if (await page.locator('[data-appt]', { hasText: ent }).count()) throw new Error('desk 1 still lists ENT appointments');
  console.log('ok: unlinking ENT hides its appointments from the desk-1 receptionist');

  // 19. Check-in, then call next moves the patient to "with doctor" on the live queue.
  await freshDemo(page);
  await staffLogin(page, 'pkr.desk1');
  await page.waitForURL(at('**/reception'), { timeout: 30000 });
  await bookWalkIn(page, 'CASH');
  await page.goto(`${BASE}/reception`);
  await page.locator('[data-appt]', { hasText: 'Ramesh Koirala' }).locator('[data-checkin]').click({ timeout: 15000 });
  await page.locator('[data-appt]', { hasText: 'Ramesh Koirala' }).getByText(en['status.CHECKED_IN']).waitFor({ timeout: 15000 });
  await page.goto(`${BASE}/reception/queue`);
  const queue = page.locator('[data-queue="as-rai-1"]');
  await queue.getByText('Ramesh Koirala').waitFor({ timeout: 15000 });
  // Demo data may have patients checked in ahead of ours: call next until ours is with the doctor.
  for (let i = 0; i < 25 && !(await queue.locator('[data-with-doctor]').getByText('Ramesh Koirala').count()); i++) {
    if (await queue.locator('[data-call-next]').isDisabled()) break; // nobody left waiting: ours was just called
    await queue.locator('[data-call-next]').click();
    await page.waitForTimeout(600);
  }
  await queue.locator('[data-with-doctor]').getByText('Ramesh Koirala').waitFor({ timeout: 15000 });
  await queue.locator('[data-with-doctor]').getByText(en['status.IN_CONSULTATION']).first().waitFor({ timeout: 15000 });
  await shots(page, 'reception-queue');
  console.log('ok: check-in then call next moves the patient to with doctor');

  // ---- Task 13: doctor workspace and pharmacy portal. ----
  // 20. Doctor starts a checked-in visit, saves a note twice (two versions), prescribes, orders a lab, closes; the lab result still goes in.
  await freshDemo(page);
  await staffLogin(page, 'pkr.desk1');
  await page.waitForURL(at('**/reception'), { timeout: 30000 });
  await bookWalkIn(page, 'CASH');
  await page.goto(`${BASE}/reception`);
  await page.locator('[data-appt]', { hasText: 'Ramesh Koirala' }).locator('[data-checkin]').click({ timeout: 15000 });
  await page.locator('[data-appt]', { hasText: 'Ramesh Koirala' }).getByText(en['status.CHECKED_IN']).waitFor({ timeout: 15000 });
  await signOut(page);
  await staffLogin(page, 'dr.rai');
  await page.waitForURL(at('**/doctor'), { timeout: 30000 });
  const mineToday = page.locator('[data-hospital-group="hos-pkr"] [data-appt]', { hasText: 'Ramesh Koirala' });
  await mineToday.locator('[data-open-visit]').click({ timeout: 15000 });
  await page.waitForURL(at('**/doctor/visit/**'), { timeout: 15000 });
  await page.fill('#vitals-form input[name=pulse]', '78');
  await page.fill('#vitals-form input[name=bpSys]', '120');
  await page.fill('#vitals-form input[name=bpDia]', '80');
  await page.click('#vitals-save');
  await page.getByText(en['visit.vitalsSaved']).first().waitFor({ timeout: 15000 });
  await page.fill('#note-text', 'Sore throat for three days.');
  await page.click('#note-save');
  await page.locator('[data-note-version]').first().waitFor({ timeout: 15000 });
  await page.fill('#note-text', 'Sore throat for three days. Throat red, no exudate.');
  await page.click('#note-save');
  await page.locator('[data-note-version]').nth(1).waitFor({ timeout: 15000 });
  if ((await page.locator('[data-note-version]').count()) !== 2) throw new Error('two saved notes should list two versions');
  if ((await page.locator('[data-note-version] textarea, [data-note-version] input').count()) !== 0) throw new Error('earlier note versions must be read-only');
  await page.fill('#dx-form input[name=text]', 'Acute pharyngitis');
  await page.click('#dx-add');
  await page.locator('[data-dx]', { hasText: 'Acute pharyngitis' }).waitFor({ timeout: 15000 });
  await page.fill('#rx-search', 'amox');
  const amox = page.locator('[data-rx-result="med-pkr-2"]');
  await amox.waitFor({ timeout: 15000 });
  if (!(await amox.innerText()).includes(en['medicine.rxBadge'])) throw new Error('prescription-only medicine should carry the Rx badge');
  await amox.locator('[data-rx-add]').click();
  const rxLine = page.locator('[data-rx-line="med-pkr-2"]');
  await rxLine.locator('input[name=dose]').fill('500 mg');
  await rxLine.locator('input[name=frequency]').fill('1-1-1');
  await rxLine.locator('input[name=days]').fill('5');
  await rxLine.locator('input[name=qty]').fill('15');
  await page.click('#rx-save');
  await page.getByText(en['visit.rxSaved']).first().waitFor({ timeout: 15000 });
  await page.check('input[name=lab][value=CBC]');
  await page.click('#lab-order');
  await page.locator('[data-lab-order]').first().waitFor({ timeout: 15000 });
  await shots(page, 'doctor-visit');
  // Unsaved input is never dropped: closing with an unsaved note asks first.
  await page.fill('#note-text', 'Sore throat for three days. Throat red, no exudate. Unsaved addendum.');
  await page.click('#close-visit');
  await page.locator('#unsaved-warning').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: en['visit.keepEditing'] }).click();
  await page.click('#note-save');
  await page.locator('[data-note-version]').nth(2).waitFor({ timeout: 15000 });
  await page.click('#close-visit');
  await page.locator('#visit-closed').waitFor({ timeout: 15000 });
  if ((await page.locator('#note-save').count()) !== 0) throw new Error('a closed visit must be read-only apart from the prescription and lab results');
  // The prescription stays editable after closing, until the pharmacy dispenses it.
  await page.locator('#rx-edit-closed').waitFor({ timeout: 15000 });
  await rxLine.locator('input[name=frequency]').fill('1-0-1');
  await page.click('#rx-save');
  await page.getByText(en['visit.rxSaved']).first().waitFor({ timeout: 15000 });
  await page.locator('[data-lab-order] input[name=resultText]').fill('Hb 13.1 g/dL');
  await page.locator('[data-lab-order] [data-lab-result]').click();
  await page.locator('[data-lab-order]').getByText(en['lab.RESULTED']).waitFor({ timeout: 15000 });
  console.log('ok: doctor starts a visit, saves two note versions, prescribes, closes, and still enters the lab result');

  // 21. Pharmacist dispenses the order: stock drops, the allocation is shown and the appointment invoice gains medicine lines.
  await signOut(page);
  await staffLogin(page, 'pkr.pharma');
  await page.waitForURL(at('**/pharmacy'), { timeout: 30000 });
  const stockOf = async () => {
    await page.goto(`${BASE}/pharmacy/stock`);
    await page.locator('[data-batch-med="med-pkr-2"]').first().waitFor({ timeout: 15000 });
    return page.locator('[data-batch-med="med-pkr-2"]').evaluateAll((rows) => rows.reduce((n, r) => n + Number(r.getAttribute('data-qty')), 0));
  };
  const before = await stockOf();
  await page.goto(`${BASE}/pharmacy`);
  const order = page.locator('[data-order]', { hasText: 'Ramesh Koirala' });
  await order.waitFor({ timeout: 15000 });
  await order.locator('[data-dispense]').click();
  await page.locator('#dispense-result [data-alloc]').first().waitFor({ timeout: 15000 });
  if (!(await page.locator('#dispense-result').innerText()).includes('Amoxicillin')) throw new Error('the invoice should gain an Amoxicillin line');
  await order.waitFor({ state: 'detached', timeout: 15000 });
  const after = await stockOf();
  if (before - after !== 15) throw new Error(`stock should drop by 15, went ${before} -> ${after}`);
  await shots(page, 'pharmacy-stock');
  console.log('ok: dispensing drops stock and adds medicine lines to the invoice');

  // 22. Over the counter, a prescription-only medicine without a prescription is refused.
  await page.goto(`${BASE}/pharmacy/counter`);
  await page.fill('#patient-search input[name=query]', '9841100001');
  await page.click('#patient-find');
  await page.locator('[data-patient]').first().click({ timeout: 15000 });
  await page.fill('#counter-search', 'amox');
  await page.locator('[data-counter-add]').first().click({ timeout: 15000 });
  await page.click('#counter-sell');
  await page.getByText(en['errors.PRESCRIPTION_REQUIRED']).first().waitFor({ timeout: 15000 });
  console.log('ok: over-the-counter Rx sale shows PRESCRIPTION_REQUIRED');

  // 23. History. Dr. Adhikari has an appointment with pt-4, so he sees the full record from every hospital (the Pokhara
  //     "Pain in knee" visit) at both his hospitals, without consent. Dr. Joshi at Lalitpur has none, so he gets the No consent notice.
  await signOut(page);
  await staffLogin(page, 'dr.adhikari');
  await page.waitForURL(at('**/doctor'), { timeout: 30000 });
  await page.goto(`${BASE}/doctor/patients/pt-4`);
  await page.locator('#treating-access').waitFor({ timeout: 15000 });
  await page.locator('#history-visits').getByText('Pain in knee').waitFor({ timeout: 15000 });
  if ((await page.locator('#no-consent').count()) !== 0) throw new Error('the treating doctor needs no consent');
  await page.selectOption('#hosp-switch', 'hos-ltp');
  await page.locator('#treating-access').waitFor({ timeout: 15000 });
  await page.locator('#history-visits').getByText('Pain in knee').waitFor({ timeout: 15000 });
  if ((await page.locator('#no-consent').count()) !== 0) throw new Error('the treating doctor needs no consent at his other hospital either');
  await signOut(page);
  await staffLogin(page, 'dr.joshi');
  await page.waitForURL(at('**/doctor'), { timeout: 30000 });
  await page.goto(`${BASE}/doctor/patients/pt-4`);
  await page.locator('#no-consent').waitFor({ timeout: 15000 });
  await page.getByText(en['history.noConsent']).first().waitFor({ timeout: 15000 });
  if ((await page.locator('#app').innerText()).includes('Pain in knee')) throw new Error('without consent other hospitals stay hidden');
  console.log('ok: the treating doctor sees every hospital\'s visits; another doctor gets the No consent notice');

  // 24. Close & call next closes the visit and brings the next waiting patient in.
  await freshDemo(page);
  await staffLogin(page, 'pkr.desk1');
  await page.waitForURL(at('**/reception'), { timeout: 30000 });
  await bookWalkIn(page, 'CASH');
  await bookWalkIn(page, 'CASH');
  await page.goto(`${BASE}/reception`);
  for (let i = 0; i < 2; i++) {
    await page.locator('[data-appt]', { hasText: 'Ramesh Koirala' }).locator('[data-checkin]').first().click({ timeout: 15000 });
    await page.waitForTimeout(800);
  }
  await page.locator('[data-appt]').getByText(en['status.CHECKED_IN']).nth(1).waitFor({ timeout: 15000 });
  await signOut(page);
  await staffLogin(page, 'dr.rai');
  await page.waitForURL(at('**/doctor'), { timeout: 30000 });
  await page.locator('[data-hospital-group="hos-pkr"] [data-appt]', { hasText: 'Ramesh Koirala' }).locator('[data-open-visit]').first().click({ timeout: 15000 });
  await page.waitForURL(at('**/doctor/visit/**'), { timeout: 15000 });
  await page.click('#close-call-next');
  await page.locator('#visit-closed').waitFor({ timeout: 15000 });
  // Demo data may have other patients waiting, so the next one called is not necessarily ours.
  await page.getByText(en['visit.closedNext'].split('{name}')[0].trim()).first().waitFor({ timeout: 15000 });
  await page.goto(`${BASE}/doctor`);
  await page.locator('[data-hospital-group="hos-pkr"]').getByText(en['status.IN_CONSULTATION']).first().waitFor({ timeout: 15000 });
  console.log('ok: close and call next completes the visit and calls the next patient');

  // 25. A doctor at two hospitals on one day (Monday: KTM mornings, LTP afternoons) sees two hospital groups; opening the LTP visit switches the session.
  await context.addInitScript(() => { globalThis.__karunNow = () => new Date('2026-12-07T03:00:00.000Z'); }); // 08:45 NPT, before both sessions
  await freshDemo(page);
  const walkInAt = async (user, dept, assignment, hall) => {
    await staffLogin(page, user);
    await page.waitForURL(at('**/reception'), { timeout: 30000 });
    await page.goto(`${BASE}/reception/book`);
    await page.fill('#patient-search input[name=query]', '9841100001');
    await page.click('#patient-find');
    await page.locator('[data-patient]').first().click({ timeout: 15000 });
    await page.locator(`#book-dept option[value="${dept}"]`).waitFor({ state: 'attached', timeout: 15000 });
    await page.selectOption('#book-dept', dept);
    await page.locator(`[data-assignment="${assignment}"]`).click({ timeout: 15000 });
    await page.locator('#picker .slot:not([disabled])').first().click({ timeout: 15000 });
    await page.locator('input[name=method][value=CASH]').check();
    await page.click('#book-confirm');
    await page.locator('.slip').waitFor({ timeout: 15000 });
    await page.goto(`${BASE}/reception`);
    await page.locator('[data-appt]', { hasText: 'Ramesh Koirala' }).locator('[data-checkin]').click({ timeout: 15000 });
    await page.locator('[data-appt]', { hasText: 'Ramesh Koirala' }).getByText(en['status.CHECKED_IN']).waitFor({ timeout: 15000 });
    await signOut(page);
  };
  await walkInAt('ktm.desk1', 'dep-ktm-gm', 'as-adhikari-1');
  await walkInAt('ltp.desk1', 'dep-ltp-gm', 'as-adhikari-2');
  await staffLogin(page, 'dr.adhikari');
  await page.waitForURL(at('**/doctor'), { timeout: 30000 });
  await page.locator('[data-hospital-group="hos-ktm"]').waitFor({ timeout: 15000 });
  await page.locator('[data-hospital-group="hos-ltp"]').waitFor({ timeout: 15000 });
  if ((await page.locator('[data-hospital-group]').count()) !== 2) throw new Error('the doctor home should show two hospital groups');
  if ((await page.locator('#hosp-switch').inputValue()) !== 'hos-ktm') throw new Error('Dr. Adhikari should start at KTM');
  await page.locator('[data-hospital-group="hos-ltp"] [data-open-visit]').click({ timeout: 15000 });
  await page.waitForURL(at('**/doctor/visit/**'), { timeout: 15000 });
  await page.locator('#note-text').waitFor({ timeout: 15000 });
  if ((await page.locator('#hosp-switch').inputValue()) !== 'hos-ltp') throw new Error('opening an LTP visit should switch the session to LTP');
  console.log('ok: a multi-hospital doctor sees both hospital groups and opens a visit at the other hospital');
} catch (e) {
  failed = true;
  console.error(`FAIL: ${e.message}`);
} finally {
  await browser.close();
}
if (problems.length > 0) {
  failed = true;
  console.error(problems.join('\n'));
}
process.exit(failed ? 1 : 0);
