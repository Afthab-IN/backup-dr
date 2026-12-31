import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Every test runs against `vite preview`, which serves the same headers as vercel.json, so the app is
// exercised under the production Content Security Policy. Any console error, page error or CSP
// violation fails the test.

type Watched = Page & { __errors: string[] };

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  (page as Watched).__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as Watched).__errors).toEqual([]);
});

const lead = (page: Page) => page.locator('main h1').first();

test('the front door leads with what Cedarline can prove and explains itself once', async ({ page }) => {
  await page.goto('/');
  await expect(lead(page)).toHaveText('3 of 11 critical systems have a restore Cedarline can prove.');
  await expect(page.locator('.readiness-figure')).toContainText('69');
  // The key counts every system, so it must not read as a breakdown of the 11 critical ones.
  const key = page.getByRole('list', { name: 'All 21 systems, not just the critical ones' });
  await expect(key).toContainText('11Proven');
  await expect(key).toContainText('4Unproven');
  await expect(page.getByRole('group', { name: /Survey map/ })).toBeVisible();
  await expect(page.getByRole('note')).toContainText('Cedarline Health is fictional');

  await page.getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByRole('note')).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.reload();
  await expect(lead(page)).toBeVisible();
  await expect(page.getByRole('note')).toHaveCount(0);

  await page.getByText('How the score works').click();
  await expect(page.getByText(/Critical systems count three times/)).toBeVisible();

  await page.getByRole('link', { name: 'Run a disaster' }).click();
  await expect(lead(page)).toHaveText('Ransomware');
});

test('the ransomware scenario routes recovery, honours dependencies and exports the order', async ({
  page,
}) => {
  await page.goto('/scenarios/ransomware');
  await expect(lead(page)).toHaveText('Ransomware');
  const legs = page.locator('.route > li');
  await expect(legs).toHaveCount(16);
  await expect(page.locator('.verdict-facts')).toContainText('11 of 16');
  await expect(page.getByRole('heading', { name: 'The climb back' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'While it is down' })).toBeVisible();

  await expect(page.locator('.climb')).not.toContainText('Crew 5');
  // The choice lives in the URL, so the radio settles after the navigation.
  await page.getByLabel('Plus two contract engineers').click();
  await expect(page).toHaveURL(/crews=5/);
  await expect(page.getByLabel('Plus two contract engineers')).toBeChecked();
  await expect(page.locator('.climb')).toContainText('Crew 5');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Recovery order as CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('cedarline-ransomware-route-2026-12-31.csv');

  await legs.first().getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'Survey notes' })).toBeVisible();
});

test('scenario assumptions change the outcome, and a clinic on a generator stays up', async ({ page }) => {
  await page.goto('/scenarios/power-loss');
  await expect(lead(page)).toHaveText('Clinic power loss');
  await page.getByRole('combobox', { name: 'Clinic' }).selectOption('asheville');
  await expect(page.getByText('Nothing goes down.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recovery order as CSV' })).toBeDisabled();

  await page.goto('/scenarios/hq-fire');
  await expect(lead(page)).toHaveText('Server room fire');
  const slider = page.locator('input[type="range"]');
  await slider.fill('24');
  const fast = await page.locator('.verdict-sub').textContent();
  await slider.fill('168');
  await expect(page.locator('.verdict-sub')).not.toHaveText(fast ?? '');
  await expect(page).toHaveURL(/hardware=168/);

  await page.getByRole('link', { name: 'EHR vendor outage' }).click();
  await expect(lead(page)).toHaveText('EHR vendor outage');
  await expect(page.getByRole('heading', { name: 'EHR downtime procedure' })).toBeVisible();
});

test('the register filters, shows gaps by HIPAA specification and exports', async ({ page }) => {
  await page.goto('/systems');
  await expect(lead(page)).toHaveText('Systems register');
  await expect(page.getByText('Showing 21 of 21')).toBeVisible();
  await page.getByLabel('Status').selectOption('unproven');
  await expect(page.getByText('Showing 4 of 21')).toBeVisible();
  await page.getByLabel('Status').selectOption('');
  await page.getByLabel('Find').fill('Castellanos');
  await expect(page.locator('.register-table tbody tr')).not.toHaveCount(0);
  await page.getByLabel('Find').fill('zzz');
  await expect(page.getByText('No system matches')).toBeVisible();
  await page.getByLabel('Find').fill('');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('cedarline-systems-2026-12-31.csv');

  await page.getByRole('button', { name: /Gaps by HIPAA specification/ }).click();
  await expect(page).toHaveURL(/show=gaps/);
  for (const cite of [
    '164.308(a)(7)(ii)(A)',
    '164.308(a)(7)(ii)(B)',
    '164.308(a)(7)(ii)(D)',
    '164.308(a)(7)(ii)(E)',
  ]) {
    await expect(page.getByText(cite, { exact: false }).first()).toBeVisible();
  }
  const gaps = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await gaps).suggestedFilename()).toBe('cedarline-gaps-2026-12-31.csv');
});

test('recording a test on a system validates, saves and lifts its score', async ({ page }) => {
  await page.goto('/systems/backup-nas');
  await expect(lead(page)).toHaveText('Backup appliance');
  await expect(page.locator('.sys-score')).toContainText('Unproven');
  const before = Number(await page.locator('.sys-score-num').textContent());

  await page.getByRole('button', { name: 'Record a test result' }).click();
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.getByText('Enter how long the restore took.')).toBeVisible();
  await expect(page.getByText('A pass needs evidence')).toBeVisible();

  await page.getByLabel('Restore took (minutes)').fill('180');
  await page.getByLabel('Witnessed by').selectOption('gachterberg');
  await page.getByLabel('Evidence').fill('Ticket IT-5555\nHash comparison of restored share');
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.getByText('Saved RT-100.')).toBeVisible();
  await expect(page.locator('.history')).toContainText('Ticket IT-5555');
  const after = Number(await page.locator('.sys-score-num').textContent());
  expect(after).toBeGreaterThan(before);
  await expect(page.locator('.sys-score')).not.toContainText('Unproven');
});

test('targets can be edited, and bad values are refused', async ({ page }) => {
  await page.goto('/systems/payroll');
  await expect(lead(page)).toHaveText('Payroll and HR');
  await page.getByLabel('RTO (hours)').fill('0');
  await page.getByRole('button', { name: 'Save targets' }).click();
  await expect(page.getByText('RTO must be at least 15 minutes.')).toBeVisible();
  await page.getByLabel('RTO (hours)').fill('2');
  await page.getByRole('button', { name: 'Save targets' }).click();
  await expect(page.getByText('Saved. Score and gaps updated.')).toBeVisible();
  await expect(page.locator('.exposure')).toBeVisible();
  // Writes reach IndexedDB in the background; give them a moment before leaving the page.
  await page.waitForTimeout(300);
  await page.goto('/systems?q=Payroll');
  await expect(page.locator('.register-table tbody tr').first().locator('td').nth(1)).toHaveText('2h');
});

test('a test can be booked, recorded from the calendar, and a booking cancelled', async ({ page }) => {
  await page.goto('/tests');
  await expect(lead(page)).toHaveText('Restore tests');
  await page.getByRole('button', { name: 'Book a test of Fax server' }).click();
  await page.getByRole('button', { name: 'Book', exact: true }).click();
  await expect(page.getByText(/Booked .* of Fax server for/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Book a test of Fax server' })).toHaveCount(0);

  const chip = page.locator('.weeks').getByRole('button', { name: /^Fax server, / });
  await chip.click();
  await page.getByRole('button', { name: 'Record the result' }).click();
  await page.getByLabel('Restore took (minutes)').fill('75');
  await page.getByLabel('Evidence').fill('Ticket IT-7001');
  await page.getByRole('button', { name: 'Save result' }).click();
  await expect(page.getByText(/Saved RT-100\. The booking is closed/)).toBeVisible();
  await expect(page.locator('.weeks').getByRole('button', { name: /^Fax server, / })).toHaveCount(0);
  await expect(page.getByText('100 of 100 tests')).toBeVisible();

  const first = page.locator('.weeks .day-item').first();
  const name = (await first.getAttribute('aria-label')) ?? '';
  await first.click();
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await expect(page.getByText('Booking cancelled.')).toBeVisible();
  await expect(page.locator('.weeks').getByRole('button', { name })).toHaveCount(0);

  await page.getByLabel('Result').selectOption('fail');
  await expect(page.locator('.log tbody tr')).not.toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('cedarline-restore-tests-2026-12-31.csv');
});

test('the contingency plan covers every specification, prints clean and exports JSON', async ({ page }) => {
  await page.goto('/plan');
  await expect(lead(page)).toHaveText('Contingency Plan');
  for (const title of [
    'Data backup plan',
    'Disaster recovery plan',
    'Emergency mode operation plan',
    'Testing and revision procedures',
    'Applications and data criticality analysis',
  ]) {
    await expect(page.getByRole('heading', { name: new RegExp(title) })).toBeVisible();
  }
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'JSON' }).click();
  expect((await download).suggestedFilename()).toBe('cedarline-contingency-plan-2026-12-31.json');

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.collar')).toBeHidden();
  await expect(page.getByRole('button', { name: /Print/ })).toBeHidden();
  await expect(lead(page)).toBeVisible();
});

test('reset puts the seeded survey back after a change', async ({ page }) => {
  await page.goto('/systems/payroll');
  await page.getByLabel('RTO (hours)').fill('1');
  await page.getByRole('button', { name: 'Save targets' }).click();
  await expect(page.getByText('Saved. Score and gaps updated.')).toBeVisible();
  await page.waitForTimeout(300);
  await page.goto('/systems?q=Payroll');
  const rto = page.locator('.register-table tbody tr').first().locator('td').nth(1);
  await expect(rto).toHaveText('1h');

  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Keep' }).click();
  await expect(page.getByRole('button', { name: 'Reset demo data' })).toBeVisible();
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Reset everything' }).click();
  await expect(page.getByRole('status').filter({ hasText: /reset/i })).toBeVisible();
  await expect(rto).toHaveText('3d');
  await page.waitForTimeout(300);
  await page.reload();
  await expect(rto).toHaveText('3d');
});

test('unknown routes and systems land on a friendly page', async ({ page }) => {
  await page.goto('/nowhere');
  await expect(lead(page)).toHaveText('Off the map');
  await page.goto('/systems/not-a-system');
  await expect(lead(page)).toHaveText('Off the map');
  await page.goto('/scenarios/meteor');
  await expect(lead(page)).toHaveText('Off the map');
  await page
    .getByRole('link', { name: /survey/i })
    .first()
    .click();
  await expect(lead(page)).toContainText('critical systems');
});

test('keyboard users can skip to the content and see where focus is', async ({ page }) => {
  await page.goto('/');
  await expect(lead(page)).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  const focus = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement as Element);
    return { outline: s.outlineStyle, shadow: s.boxShadow };
  });
  expect(focus.outline !== 'none' || focus.shadow !== 'none').toBe(true);
});

test.describe('phone width', () => {
  test.use({ viewport: { width: 375, height: 812 } });
  for (const path of [
    '/',
    '/scenarios/ransomware',
    '/scenarios/hq-fire',
    '/systems',
    '/systems?show=gaps',
    '/systems/ehr',
    '/tests',
    '/plan',
    '/nope',
  ]) {
    test(`no sideways page scroll on ${path}`, async ({ page }) => {
      await page.goto(path);
      await lead(page).waitFor();
      await page.waitForTimeout(300);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(375);
    });
  }
});

test('the preview server sends the production headers and the app runs under them', async ({ page }) => {
  const res = await page.goto('/');
  const headers = res?.headers() ?? {};
  const csp = headers['content-security-policy'] ?? '';
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("style-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBeTruthy();
  expect(headers['permissions-policy']).toBeTruthy();
  // HSTS is only meaningful over HTTPS, so the preview server leaves it out; vercel.json carries it.
  await expect(lead(page)).toBeVisible();
  for (const path of ['/scenarios/ransomware', '/systems', '/systems/ehr', '/tests', '/plan']) {
    await page.goto(path);
    await expect(lead(page)).toBeVisible();
  }
});

test('built HTML has no inline scripts or styles, so the strict CSP holds', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)];
  expect(inline).toEqual([]);
  expect(html).not.toMatch(/\sstyle="/);
  expect(html).not.toMatch(/<style/);
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    headers: { headers: { key: string; value: string }[] }[];
  };
  const csp = vercel.headers[0]?.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');
  expect(csp).toContain("frame-ancestors 'none'");
  const keys = vercel.headers[0]?.headers.map((h) => h.key) ?? [];
  expect(keys).toEqual(
    expect.arrayContaining([
      'Strict-Transport-Security',
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ]),
  );
});
