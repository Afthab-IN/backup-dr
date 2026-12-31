import { test, type Page } from '@playwright/test';

// Writes the README screenshots. Run with `pnpm screenshots`.
const out = (name: string) => `docs/screenshots/${name}.png`;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function settle(page: Page) {
  await page.locator('main h1').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
}

async function scrollTo(page: Page, selector: string, offset = 16) {
  await page
    .locator(selector)
    .first()
    .evaluate((el, o) => {
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - o);
    }, offset);
  await page.waitForTimeout(200);
}

test('survey front door', async ({ page }) => {
  await page.goto('/');
  await settle(page);
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: out('survey') });
});

test('ransomware scenario', async ({ page }) => {
  await page.goto('/scenarios/ransomware');
  await settle(page);
  await page.screenshot({ path: out('scenario') });
});

test('the climb back', async ({ page }) => {
  await page.goto('/scenarios/hq-fire');
  await settle(page);
  await scrollTo(page, '.sc-profile', 24);
  await page.screenshot({ path: out('climb') });
});

test('contingency plan', async ({ page }) => {
  await page.goto('/plan');
  await settle(page);
  await scrollTo(page, '.doc', 24);
  await page.screenshot({ path: out('plan') });
});
