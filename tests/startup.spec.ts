import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('recovers from a failed sample request without leaving a blank editor', async ({ page }) => {
  let releaseSample: () => void = () => {};
  const pending = new Promise<void>((resolve) => { releaseSample = resolve; });
  await page.route('**/fixtures/northstar-acquisition.docx', async (route) => {
    await pending;
    await route.fulfill({ status: 503, body: 'Sample temporarily unavailable' });
  }, { times: 1 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Opening the sample document…')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download DOCX' })).toBeDisabled();
  releaseSample();
  await expect(page.getByText('The sample document could not open.')).toBeVisible();
  await page.getByRole('link', { name: 'Reload and retry' }).click();
  await expect(page.locator('#editor')).toContainText('Asset Purchase Agreement');
  await expect(page.locator('#changes-count')).toHaveText('3');
  await expect(page.getByRole('link', { name: 'Reload and retry' })).toBeHidden();
});

test('recovers when a deployment leaves the page without its entry script', async ({ page }) => {
  const entryScript = /\/assets\/main-[^/]+\.js$/;
  await page.route(entryScript, (route) => route.fulfill({ status: 404 }));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('The editor did not load.')).toBeVisible();
  await page.unroute(entryScript);
  await page.getByRole('link', { name: 'Reload and retry' }).click();
  await expect(page.locator('#editor')).toContainText('Asset Purchase Agreement');
  await expect(page.getByRole('button', { name: 'Download DOCX' })).toBeEnabled();
});
