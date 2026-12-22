import { expect } from '@playwright/test';
import { abortedCalls, expectGoodScreen, reviewsByTheSecondService, test, uploadCv } from './helpers.js';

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
