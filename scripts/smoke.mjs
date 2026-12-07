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
    if (m.type() === 'error') problems.push(`console.error: ${m.text()}`);
  });
}

async function staffLogin(page, username) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name=username]', username);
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
  await page.waitForURL('**/reception', { timeout: 30000 });
  console.log('ok: ktm.desk1 -> /reception');

  // 2. Same context (same mock DB), device id lost: the device is no longer registered.
  await page.click('#logout');
  await page.waitForURL('**/login');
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
  await page.waitForURL('**/patient', { timeout: 30000 });
  console.log('ok: patient -> /patient');

  // 4. "Reset demo data" reseeds and registers the current device again.
  await page.click('#logout');
  await page.goto(`${BASE}/login`);
  await page.click('#reset-demo');
  await page.waitForLoadState('load');
  await staffLogin(page, 'ktm.desk1');
  await page.waitForURL('**/reception', { timeout: 30000 });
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
  await page.waitForURL('**/patient/login**', { timeout: 15000 });
  await page.fill('input[name=phone]', '9841100001');
  await page.click('#otp-request button[type=submit]');
  await page.fill('input[name=otp]', '123456');
  await page.click('#otp-verify button[type=submit]');
  await page.waitForURL('**/book**', { timeout: 30000 });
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
