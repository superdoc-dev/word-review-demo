import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';

async function openFind(page: Page, path = '/') {
  await page.goto(path);
  await page.locator('#find').click();
  await expect(page.locator('#find-query')).toBeFocused();
  await expect(page.locator('#find-replacement')).toBeHidden();
}

test('find navigates without editing, and an Editing replacement adds no tracked revision', async ({ page }) => {
  await openFind(page);
  const query = page.locator('#find-query');
  const count = page.locator('#find-count');
  await query.fill('Seller');
  await expect(count).toHaveText('1 / 8');
  await page.getByRole('button', { name: 'Next match' }).click();
  await expect(count).toHaveText('2 / 8');
  await page.getByRole('button', { name: 'Previous match' }).click();
  await expect(count).toHaveText('1 / 8');

  await page.locator('#find-toggle-replace').click();
  await page.locator('#find-replacement').fill('Transferor');
  await page.locator('#find-replace').click();
  await expect(page.locator('#find-feedback')).toHaveText('1 replacement made.');
  await expect(count).toHaveText('1 / 7');
  await expect(page.locator('#editor')).toContainText('Transferor');
  await expect(page.locator('#changes-count')).toHaveText('3');

  await page.locator('#document-mode').selectOption('viewing');
  await expect(page.locator('#find-toggle-replace')).toBeHidden();
  await expect(page.locator('#find-replacement')).toBeHidden();
  await expect(count).toHaveText('1 / 7');
  await query.fill('unmatched term');
  await expect(count).toHaveText('0 matches');
  await expect(page.getByRole('button', { name: 'Next match' })).toBeDisabled();
  await query.press('Escape');
  await expect(page.locator('#find-bar')).toBeHidden();
  await expect(page.locator('#find')).toBeFocused();
});

test.describe('phone', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 700 } });

  test('mobile Suggesting replaces native Word redlines and confirms the batch count', async ({ page }, info) => {
    await openFind(page);
    await page.locator('#document-mode').selectOption('suggesting');
    await page.locator('#find-query').fill('Seller');
    await expect(page.locator('#find-count')).toHaveText('1 / 8');
    await page.locator('#find-toggle-replace').tap();
    await page.locator('#find-replacement').fill('Transferor');
    await page.setViewportSize({ width: 390, height: 395 });
    await expect(page.locator('#find-replace')).toBeInViewport({ ratio: 1 });
    await page.locator('#find-replace').tap();
    await expect(page.locator('#find-feedback')).toHaveText('1 replacement made.');
    await expect(page.locator('#find-count')).toHaveText('1 / 7');

    const confirm = page.getByRole('dialog', { name: 'Replace all 7 matches?' });
    await page.locator('#find-replace-all').tap();
    await expect(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Cancel' }).tap();
    await expect(confirm).toBeHidden();
    await expect(page.locator('#find-count')).toHaveText('1 / 7');
    await page.locator('#find-replace-all').tap();
    await confirm.getByRole('button', { name: 'Replace all' }).tap();
    await expect(page.locator('#find-feedback')).toHaveText('7 replacements made.');
    await expect(page.locator('#find-count')).toHaveText('0 matches');
    await page.locator('#find-close').tap();

    const path = info.outputPath('find-replaced-reviewed.docx');
    const pending = page.waitForEvent('download');
    await page.locator('#download').click();
    await (await pending).saveAs(path);
    const xml = strFromU8(unzipSync(await readFile(path))['word/document.xml']);
    const counts = await page.evaluate(xml => {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
      const changes = (tag: string, text: string) => [...doc.getElementsByTagNameNS(word, tag)].filter(node =>
        node.textContent === text && node.getAttributeNS(word, 'author') === 'Local Reviewer').length;
      return [changes('del', 'Seller'), changes('ins', 'Transferor')];
    }, xml);
    expect(counts).toEqual([8, 8]);
    await page.goto('/open/');
    await page.locator('input[type=file]').setInputFiles(path);
    // The editor groups the confirmed batch as a single review decision.
    await expect(page.locator('#changes-count')).toHaveText('5');
    await page.locator('#editor [data-track-change-ids]').filter({ hasText: 'Transferor' }).first().tap();
    await expect(page.locator('#after')).toContainText('Transferor');
    await page.getByRole('button', { name: 'Reject', exact: true }).tap();
    await expect(page.locator('#changes-count')).toHaveText('4');
  });
});
