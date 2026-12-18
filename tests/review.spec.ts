import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const fixture = 'public/fixtures/northstar-extended.docx';
const comment = 'Which licenses require written consent from the vendor?';
const reply = 'Confirm the vendor consent list before Closing.';

async function downloadCopy(page: Page, destination: string) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download DOCX' }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/[ _]reviewed\.docx$/);
  await download.saveAs(destination);
  const packageParts = unzipSync(await readFile(destination));
  return {
    document: strFromU8(packageParts['word/document.xml']),
    comments: strFromU8(packageParts['word/comments.xml']),
    parts: Object.keys(packageParts),
  };
}

test('accepts, rejects, replies, then preserves the open revision in Word format', async ({ page }, info) => {
  await page.goto('/');
  await expect(page.locator('#changes-count')).toHaveText('3');
  await expect(page.locator('#before')).toHaveText('30 days');
  await expect(page.locator('#after')).toHaveText('10 days');
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.locator('#changes-count')).toHaveText('2');
  await expect(page.locator('#before')).toHaveText('90 days');
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page.locator('#changes-count')).toHaveText('1');
  await expect(page.locator('#doc-status')).toHaveText('Unsaved changes');
  await page.locator('#comments-tab').click();
  await expect(page.locator('#comment-thread')).toContainText(comment);
  await expect(page.locator('#new-comment')).toBeHidden();
  await page.getByRole('button', { name: 'Reply to thread' }).click();
  await page.locator('#reply-text').fill(reply);
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(page.getByText(reply, { exact: true })).toBeVisible();

  const reviewed = info.outputPath('northstar-reviewed.docx');
  const exported = await downloadCopy(page, reviewed);
  expect(exported.document).not.toContain('30 days');
  expect(exported.document).not.toContain('60 days');
  expect(exported.document).toContain('10 days');
  expect(exported.document).toContain('90 days');
  expect(exported.document).toMatch(/<w:del[ >]/);
  expect(exported.document).toMatch(/<w:ins[ >]/);
  expect(exported.document).toContain('REF DeliverySchedule');
  expect(exported.document).toContain('<w:tbl>');
  expect(exported.parts).toContain('word/numbering.xml');
  expect(exported.parts).toContain('word/footnotes.xml');
  expect(exported.comments).toContain(reply);

  await page.goto('/open/');
  await page.locator('input[type=file]').setInputFiles(reviewed);
  await expect(page.locator('#changes-count')).toHaveText('1');
  await expect(page.locator('#after')).toHaveText('before Closing');
  await page.locator('#comments-tab').click();
  await expect(page.locator('#comment-thread')).toContainText(comment);
  await expect(page.getByText(reply, { exact: true })).toBeVisible();
});

test('edits the long local fixture and preserves the current document on invalid input', async ({ page }, info) => {
  const outbound: string[] = [];
  const methods: string[] = [];
  const localOrigin = new URL(process.env.REDLINE_BASE_URL || 'http://127.0.0.1:4173/').origin;
  page.on('request', (request) => {
    if (!request.url().startsWith('blob:') && new URL(request.url()).origin !== localOrigin) outbound.push(new URL(request.url()).origin);
    if (!['GET', 'HEAD'].includes(request.method())) methods.push(request.method());
  });

  await page.goto('/open/');
  await expect(page.getByRole('button', { name: 'Choose a DOCX' })).toBeVisible();
  await page.locator('input[type=file]').setInputFiles(fixture);
  await expect(page.locator('#changes-count')).toHaveText('3');
  const mode = page.getByRole('combobox', { name: 'Document mode' });
  await expect(mode).toHaveValue('editing');
  await expect(page.getByRole('button', { name: 'Document mode' })).toHaveCount(0);
  await page.locator('#reviewer').click();
  await page.getByLabel('Display name').fill('Case Reviewer');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('#reviewer-name')).toHaveText('Case Reviewer');

  const passage = page.locator('#editor').getByText('This Asset Purchase Agreement is entered into', { exact: false }).first();
  await passage.click({ position: { x: 10, y: 7 } });
  await page.keyboard.type('Direct copy. ');
  await expect(page.locator('#editor')).toContainText('Direct copy.');
  await expect(page.locator('#changes-count')).toHaveText('3');

  await mode.selectOption('suggesting');
  await page.locator('#editor').getByText('The Buyer will deliver the purchase price', { exact: false }).first()
    .click({ position: { x: 10, y: 7 } });
  await page.keyboard.type('Review copy. ');
  await expect(page.locator('#changes-count')).toHaveText('4');
  await expect(page.locator('#doc-status')).toHaveText('Unsaved changes');
  await mode.selectOption('viewing');
  await page.locator('#editor').getByText('At Closing, the Seller will transfer', { exact: false }).first().click();
  await page.keyboard.type('Blocked edit.');
  await expect(page.locator('#editor')).not.toContainText('Blocked edit.');
  await expect(page.getByRole('button', { name: 'Accept', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Reject', exact: true })).toBeDisabled();
  await mode.selectOption('editing');
  await expect(page.getByRole('button', { name: 'Accept', exact: true })).toBeEnabled();

  await page.locator('input[type=file]').setInputFiles({ name: 'private-test.docx', mimeType: 'application/zip', buffer: Buffer.from('invalid ZIP') });
  await expect(page.locator('#notice')).toContainText('could not be read');
  await expect(page.locator('#file-name')).toHaveText('northstar-extended.docx');
  await expect(page.locator('#doc-status')).toHaveText('Unsaved changes');

  const exported = await downloadCopy(page, info.outputPath('northstar-long-reviewed.docx'));
  expect(exported.document).toContain('Direct copy.');
  expect(exported.document).not.toMatch(/<w:ins [^>]*>(?:(?!<\/w:ins>).)*Direct copy\./s);
  expect(exported.document).toMatch(/<w:ins [^>]*w:author="Case Reviewer"[^>]*>(?:(?!<\/w:ins>).)*Review copy\./s);
  expect(exported.document).not.toContain('Blocked edit.');
  expect(exported.document).toContain('Closing deliverables');
  expect(outbound).toEqual([]);
  expect(methods).toEqual([]);
});

test('phone opens a lower-document thread, replies, dismisses and reopens', async ({ browser }) => {
  const page = await browser.newPage({
    baseURL: process.env.REDLINE_BASE_URL || 'http://127.0.0.1:4173/',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Download DOCX' })).toBeEnabled();
  await page.getByRole('button', { name: 'Review', exact: true }).tap();
  await page.locator('#comments-tab').tap();
  await expect(page.locator('#comment-thread')).toContainText(comment);
  await expect(page.locator('#comment-switcher')).toBeHidden();
  await page.getByRole('button', { name: 'Close review' }).tap();
  const commentMark = page.locator('[data-comment-ids]').filter({ hasText: 'all transferable licenses' });
  await commentMark.tap();
  await expect(page.locator('#review-panel')).toBeVisible();
  await expect(page.getByText(comment, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reply to thread' }).tap();
  await page.locator('#reply-text').fill(reply);
  await page.setViewportSize({ width: 390, height: 455 });
  await expect(page.getByRole('button', { name: 'Reply', exact: true })).toBeInViewport();
  await expect(page.locator('#reply-context')).toHaveText('all transferable licenses');
  await expect(page.locator('#reply-context')).toBeInViewport();
  await expect(page.locator('#comment-thread .comment-anchor')).toBeHidden();
  await expect.poll(() => page.locator('#review-title').evaluate((title) => {
    const rect = title.getBoundingClientRect();
    return title.contains(document.elementFromPoint(rect.left + 8, rect.top + rect.height / 2));
  })).toBe(true);
  await page.getByRole('button', { name: 'Reply', exact: true }).tap();
  await expect(page.getByText(reply, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close review' }).tap();
  await expect(page.locator('#review-panel')).toBeHidden();
  await commentMark.tap();
  await expect(page.getByText(reply, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close review' }).tap();
  await page.locator('#editor [data-track-change-ids]').filter({ hasText: 'before Closing' }).first().tap();
  await expect(page.locator('#after')).toHaveText('before Closing');
  await page.getByRole('button', { name: 'Reject', exact: true }).tap();
  await expect(page.locator('#review-status')).toContainText('Change rejected');
  await page.close();
});

test('Comments opens a thread, remembers the chosen thread, and handles an empty document', async ({ page }) => {
  const parts = unzipSync(await readFile('public/fixtures/northstar-acquisition.docx'));
  const doc = strFromU8(parts['word/document.xml']);
  const comments = strFromU8(parts['word/comments.xml']);
  const second = 'Is the notice sent to both parties?';
  const secondAnchor = 'Purchased Assets';
  const appendix = doc.indexOf('of the Purchased Assets.') + 'of the '.length;
  expect(appendix).toBeGreaterThan('of the '.length);
  const extraMarkup = `<w:commentRangeStart w:id="1"/><w:r><w:t>${secondAnchor}</w:t></w:r><w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r>`;
  const docWithTwo = doc.slice(0, appendix) + doc.slice(appendix).replace(
    `${secondAnchor}.`, `</w:t></w:r>${extraMarkup}<w:r><w:t>.`,
  );
  const withTwo = Buffer.from(zipSync({ ...parts,
    'word/document.xml': strToU8(docWithTwo),
    'word/comments.xml': strToU8(comments.replace('</w:comments>', `<w:comment w:id="1" w:author="Alex Kim"><w:p><w:r><w:t>${second}</w:t></w:r></w:p></w:comment></w:comments>`)),
  }));
  const without = Buffer.from(zipSync({ ...parts,
    'word/document.xml': strToU8(doc.replace(/<w:comment(?:RangeStart|RangeEnd|Reference)\b[^>]*\/>/g, '')),
    'word/comments.xml': strToU8(comments.replace(/<w:comment\b[^>]*>[\s\S]*?<\/w:comment>/g, '')),
  }));
  let fixture = withTwo;
  await page.route('**/fixtures/northstar-acquisition.docx', (route) => route.fulfill({ body: fixture }));
  await page.goto('/');
  await expect(page.locator('#comments-count')).toHaveText('2');
  await page.locator('#comments-tab').click();
  const thread = page.locator('#comment-thread');
  await expect(thread.locator('.comment-entry')).toHaveCount(1);
  await page.locator('#comment-switcher summary').click();
  const alternative = page.locator('#comment-list button');
  const selected = (await alternative.innerText()).trim().split('\n').at(-1)!;
  await alternative.click();
  await expect(thread).toContainText(selected);
  await page.locator('#changes-tab').click();
  await page.locator('#comments-tab').click();
  await expect(thread).toContainText(selected);
  await page.locator('#editor [data-comment-ids]').filter({ hasText: 'all transferable licenses' }).click();
  await expect(thread).toContainText(comment);

  fixture = without;
  await page.reload();
  await expect(page.locator('#comments-count')).toHaveText('0');
  await page.locator('#comments-tab').click();
  await expect(thread).toContainText('No comments yet.');
  await expect(page.locator('#new-comment')).toBeHidden();
  await expect(page.locator('#comment-switcher')).toBeHidden();
});
