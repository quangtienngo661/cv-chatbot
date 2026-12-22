import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import { cvPdf } from './cv.js';

const test = base.extend<{ noConsoleErrors: void }>({
  // Its own client address, so one test never uses up another's rate limit.
  // Playwright reads the fixtures a function needs from this pattern, here none.
  // oxlint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, use, testInfo) => use({ 'x-real-ip': testInfo.testId }),
  noConsoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      page.on('pageerror', (error) => errors.push(String(error)));
      await use();
      // A blocked script or style shows up here, so this also checks the content security policy.
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const compose = fileURLToPath(new URL('../deploy/docker-compose.test.yml', import.meta.url));
/** How many rows the API's record of its calls to the AI services holds that match, read from its database. */
const calls = (where: string) => {
  const query = `SELECT count(*) FROM ai_calls WHERE ${where}`;
  const psql = ['exec', '--no-TTY', 'postgres', 'psql', '--username', 'cvf', '--dbname', 'cvf', '-tAc', query];
  return Number(execFileSync('docker', ['compose', '--file', compose, ...psql], { encoding: 'utf8' }));
};
const abortedCalls = () => calls("outcome = 'aborted'");
const reviewsByTheSecondService = () => calls("provider = 'cloudflare' AND kind = 'review' AND outcome = 'ok'");

/** What every screen has to satisfy. */
async function expectGoodScreen(page: Page) {
  const overflowing = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('.scroll, .page')]
      .filter((element) => element.scrollWidth !== element.clientWidth)
      .map((element) => element.className || element.tagName),
  );
  expect(overflowing, 'scrolls sideways').toEqual([]);

  const small: string[] = [];
  for (const target of await page.locator('button:visible, textarea:visible').all()) {
    const box = await target.boundingBox();
    if (box && (box.width < 44 || box.height < 44)) small.push(await target.evaluate((element) => element.outerHTML));
  }
  expect(small, 'smaller than 44 px').toEqual([]);

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  // Contrast was measured, not skipped.
  expect(axe.passes.map((pass) => pass.id)).toContain('color-contrast');
}

async function uploadCv(page: Page, extra?: string) {
  await page.goto('/');
  await expect(page.getByText('Groq (not retained)')).toBeVisible();
  await page.getByTestId('file-input').setInputFiles(await cvPdf(extra));
  await expect(page.getByRole('heading', { name: 'Verdict' })).toBeVisible();
}

test('upload, review, ask, stop and close', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Groq (not retained)')).toBeVisible();
  await expectGoodScreen(page);

  await uploadCv(page);
  await expectGoodScreen(page);

  const question = page.getByRole('textbox', { name: 'Your question' });
  const stop = page.getByRole('button', { name: 'Stop' });
  await page.getByRole('button', { name: 'Which bullet should I fix first?' }).click();
  // The first words are on screen while the rest is still being written.
  await expect(page.getByText('Start with')).toBeVisible();
  await expect(stop).toBeVisible({ timeout: 0 });
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: 30_000 });
  await expectGoodScreen(page);

  // "Save as PDF" prints the review and nothing around it.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('heading', { name: 'Verdict' })).toBeVisible();
  await expect(question).toBeHidden();
  await expect(page.getByRole('banner')).toBeHidden();
  await expect(page.getByText('Start with')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Download .md' })).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  const before = abortedCalls();
  await question.fill('What about my skills?');
  await question.press('Enter');
  await expect(page.getByText('Start with')).toHaveCount(2);
  await stop.click();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
  // Stopping in the browser also stops the call to the AI service.
  await expect.poll(abortedCalls).toBe(before + 1);
  await expectGoodScreen(page);

  await page.getByRole('button', { name: 'Close chat' }).click();
  await expect(page.getByText('Start with')).toHaveCount(0);
  await expectGoodScreen(page);
});

test('still reviews when the first service is down', async ({ page }) => {
  const before = reviewsByTheSecondService();
  await uploadCv(page, '[[stub:groq=503]]');
  await expect.poll(reviewsByTheSecondService).toBe(before + 1);
});
