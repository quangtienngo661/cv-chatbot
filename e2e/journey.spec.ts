// The rest of the journey beside smoke.spec.ts: a failed reply, the exports and the admin pages.
import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { expectGoodScreen, reviewsByTheSecondService, test, uploadCv } from './helpers.js';

const ADMIN = { email: 'admin@example.com', password: 'e2e-only-password' };
const FAILED_REQUEST = expect.stringContaining('Failed to load resource');

test('retries a reply that failed, then exports the review', async ({ page, consoleErrors }) => {
  await page.addInitScript(() => {
    window.print = () => void (document.body.dataset.printed = 'yes');
  });
  await uploadCv(page);

  // The first attempt never arrives, as when the connection drops.
  await page.route('**/api/chat', (route) => route.abort(), { times: 1 });
  await page.getByRole('textbox', { name: 'Your question' }).fill('Which bullet should I fix first?');
  await page.getByRole('textbox', { name: 'Your question' }).press('Enter');
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  await expectGoodScreen(page);
  await retry.click();
  await expect(page.getByText('Start with')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: 30_000 });
  await expect(retry).toHaveCount(0);
  expect(consoleErrors.splice(0)).toEqual([FAILED_REQUEST]);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download .md' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('cv-review.md');
  expect(await readFile(await file.path(), 'utf8')).toMatch(/^# CV review\n\n## Verdict\n/);

  await page.getByRole('button', { name: 'Save as PDF' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');

  await page.getByRole('button', { name: 'Close chat' }).click();
  await expect(page.getByText('Start with')).toHaveCount(0);
});

async function setGroq(page: Page, inUse: boolean) {
  await page.goto('/admin/providers');
  await page.getByRole('group', { name: 'Groq' }).getByRole('checkbox', { name: 'In use' }).setChecked(inUse);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved.')).toBeVisible();
}

test('an admin turns Groq off, and the next review comes from Cloudflare', async ({ page, consoleErrors }) => {
  await page.goto('/admin');
  // Without a session the page sends the visitor to sign in.
  await expect(page).toHaveURL(/\/admin\/login$/);
  expect(consoleErrors.splice(0).every((line) => line.includes('401'))).toBe(true);
  await expectGoodScreen(page);

  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Password').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Last 24 hours' })).toBeVisible();
  await expectGoodScreen(page);

  await page.getByRole('link', { name: 'Prompts' }).click();
  await expect(page.getByRole('textbox', { name: 'Prompt' })).toHaveValue(/\{\{CANARY\}\}/);
  await expectGoodScreen(page);

  // Moving a service by keyboard leaves the focus on the button, so it can be pressed again. Nothing is saved.
  await page.getByRole('link', { name: 'Providers' }).click();
  const down = page.getByRole('group', { name: 'Groq' }).getByRole('button', { name: 'Move down' });
  await down.focus();
  await down.press('Enter');
  await expect(down).toBeFocused();
  await down.press('Enter');
  await expect(down).toBeFocused();

  try {
    await setGroq(page, false);
    await expectGoodScreen(page);
    // A button that does nothing looks different from one that does.
    const background = (name: string) =>
      page
        .getByRole('group', { name: 'Groq' })
        .getByRole('button', { name })
        .evaluate((button) => getComputedStyle(button).backgroundColor);
    expect(await background('Move up')).not.toBe(await background('Move down'));
    const before = reviewsByTheSecondService();
    await page.goto('/');
    await expect(page.getByText('Cloudflare Workers AI (not retained or used for training)')).toBeVisible();
    await expect(page.getByText('Groq (not retained)')).toHaveCount(0);
    await uploadCv(page, undefined, 'Cloudflare Workers AI (not retained or used for training)');
    await expect.poll(reviewsByTheSecondService).toBe(before + 1);
  } finally {
    // The other tests expect the services as they were.
    await setGroq(page, true);
  }

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/admin\/login$/);
});

test('cannot send the password by itself before the page is ready', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Password').fill(ADMIN.password);
  await page.getByLabel('Password').press('Enter');
  await page.waitForTimeout(500);
  expect(page.url()).not.toContain('password');
  await context.close();
});
