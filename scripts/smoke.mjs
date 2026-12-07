// Browser smoke test: node scripts/smoke.mjs (dev server must be running; SMOKE_URL overrides http://localhost:3000).
// Fails on any page error or console error.
import { chromium } from 'playwright-core';
import { en } from '../src/i18n/en.ts';

const BASE = (process.env.SMOKE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const problems = [];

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
  // 5. The patient pages still load without page or console errors.
  await page.click('#logout');
  for (const path of ['/', '/doctors', '/hospitals', '/book', '/my-appointments']) {
    await page.goto(`${BASE}${path}`);
    await page.waitForSelector('#app *', { timeout: 15000 });
  }
  console.log('ok: patient pages load');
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
