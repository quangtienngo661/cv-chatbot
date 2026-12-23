import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import { cvPdf } from './cv.js';

export const test = base.extend<{ consoleErrors: string[] }>({
  // Its own client address, so one test never uses up another's rate limit.
  // Playwright reads the fixtures a function needs from this pattern, here none.
  // oxlint-disable-next-line no-empty-pattern
  extraHTTPHeaders: async ({}, use, testInfo) => use({ 'x-real-ip': testInfo.testId }),
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
      page.on('pageerror', (error) => errors.push(String(error)));
      // A test that makes a request fail on purpose takes the expected lines out.
      await use(errors);
      // A blocked script or style shows up here, so this also checks the content security policy.
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

const compose = fileURLToPath(new URL('../deploy/docker-compose.test.yml', import.meta.url));
/** How many rows the API's record of its calls to the AI services holds that match, read from its database. */
export const calls = (where: string) => {
  const query = `SELECT count(*) FROM ai_calls WHERE ${where}`;
  const psql = ['exec', '--no-TTY', 'postgres', 'psql', '--username', 'cvf', '--dbname', 'cvf', '-tAc', query];
  return Number(execFileSync('docker', ['compose', '--file', compose, ...psql], { encoding: 'utf8' }));
};
export const abortedCalls = () => calls("outcome = 'aborted'");
export const reviewsByTheSecondService = () => calls("provider = 'cloudflare' AND kind = 'review' AND outcome = 'ok'");

/** What every screen has to satisfy. */
export async function expectGoodScreen(page: Page) {
  // After a redirect the page can be without its title for a moment. One that never gets a title still fails here.
  await expect(page).toHaveTitle(/\S/);

  const overflowing = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('.scroll, .page')]
      .filter((element) => element.scrollWidth !== element.clientWidth)
      .map((element) => element.className || element.tagName),
  );
  expect(overflowing, 'scrolls sideways').toEqual([]);

  // Only the content area may scroll. If the page does too, the header and the question box scroll away with it.
  const { scrollHeight, clientHeight } = await page.evaluate(() => {
    const { scrollHeight, clientHeight } = document.documentElement;
    return { scrollHeight, clientHeight };
  });
  expect(scrollHeight, 'the page itself scrolls down').toBe(clientHeight);

  const small: string[] = [];
  for (const target of await page
    .locator(
      'button:visible, textarea:visible, select:visible, nav a:visible, input:not([type=checkbox], [type=file]):visible',
    )
    .all()) {
    const box = await target.boundingBox();
    if (box && (box.width < 44 || box.height < 44)) small.push(await target.evaluate((element) => element.outerHTML));
  }
  expect(small, 'smaller than 44 px').toEqual([]);

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  // Contrast was measured, not skipped.
  expect(axe.passes.map((pass) => pass.id)).toContain('color-contrast');
}

/** `listed` is a service the privacy notice has to name before the file is picked. */
export async function uploadCv(page: Page, extra?: string, listed = 'Groq (not retained)') {
  await page.goto('/');
  await expect(page.getByText(listed)).toBeVisible();
  await page.getByTestId('file-input').setInputFiles(await cvPdf(extra));
  await expect(page.getByRole('heading', { name: 'Verdict' })).toBeVisible();
}
