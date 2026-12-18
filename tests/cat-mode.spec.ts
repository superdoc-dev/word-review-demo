import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const baseURL = process.env.REDLINE_BASE_URL || 'http://127.0.0.1:4173/';
const httpCredentials = process.env.REDLINE_REVIEW_PASSWORD
  ? { username: 'review', password: process.env.REDLINE_REVIEW_PASSWORD } : undefined;

async function start(page: Page) {
  await page.goto('/');
  await expect(page.locator('#changes-count')).toHaveText('3');
  await page.getByRole('button', { name: 'Laser Cat Mode', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toBeEnabled();
}

async function review(page: Page, before: string, after: string) {
  await expect(page.locator('#before')).toHaveText(before);
  await expect(page.locator('#after')).toHaveText(after);
}

test('repeated Cat Mode shots preserve independent Word decisions and export', async ({ page }, info) => {
  await start(page);
  await expect(page.locator('#document-mode')).toHaveValue('editing');
  await expect(page.locator('#changes-count')).toHaveText('3');
  await expect(page.locator('#review-panel')).toBeHidden();
  await expect(page.locator('#cat-before')).toHaveText('updated schedule');
  await expect(page.locator('#cat-after')).toHaveText('signed schedule');
  await page.keyboard.press('Space');
  await expect(page.locator('#changes-count')).toHaveText('4');
  await review(page, 'updated schedule', 'signed schedule');
  await expect(page.locator('#change-figure')).toBeHidden();
  await expect(page.locator('#change-author')).toHaveText('Redline Cat');
  await expect(page.locator('#cat-before')).toHaveText('The notice');
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await expect(page.locator('#changes-count')).toHaveText('5');
  await review(page, 'The notice', '');
  await expect(page.locator('#cat-before')).toHaveText('must include');
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await expect(page.locator('#changes-count')).toHaveText('6');
  await review(page, 'must include', '');

  await page.getByRole('button', { name: 'Next target' }).click();
  await expect(page.locator('#cat-location')).toContainText('Post-Closing');
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await expect(page.locator('#changes-count')).toHaveText('7');
  await review(page, 'provide reasonable access', 'provide electronic access');

  await page.getByRole('button', { name: 'Next target' }).click();
  await expect(page.locator('#cat-location')).toContainText('Exhibit A');
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await expect(page.locator('#changes-count')).toHaveText('8');
  await expect(page.locator('#cat-progress')).toHaveText('5 edits');
  await review(page, 'records retained by the Seller', 'records listed in the retention schedule');

  // Leave the Exhibit A shot pending, accept the first and reject the second.
  await page.getByRole('button', { name: 'Exit Cat Mode' }).click();
  await expect(page.locator('#cat-dock')).toBeHidden();
  await page.locator('#editor [data-track-change-ids]').filter({ hasText: 'The notice' }).click();
  await review(page, 'The notice', '');
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page.locator('#changes-count')).toHaveText('7');
  await review(page, 'must include', '');
  await page.locator('#editor [data-track-change-ids]').filter({ hasText: 'signed schedule' }).click();
  await review(page, 'updated schedule', 'signed schedule');
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.locator('#changes-count')).toHaveText('6');
  await expect(page.locator('#review-status')).toHaveText('Change accepted.');
  await page.locator('#editor [data-track-change-ids]').filter({ hasText: 'provide electronic' }).click();
  await review(page, 'provide reasonable access', 'provide electronic access');
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page.locator('#changes-count')).toHaveText('5');
  await expect(page.locator('#review-status')).toHaveText('Change rejected.');
  const mark = page.locator('[data-comment-ids]').filter({ hasText: 'all transferable licenses' });
  await mark.click();
  await page.getByRole('button', { name: 'Reply to thread' }).click();
  await page.locator('#reply-text').fill('Cat Mode proof: please confirm the listed licenses.');
  await page.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(page.getByText('Cat Mode proof: please confirm the listed licenses.', { exact: true })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download DOCX' }).click();
  const path = info.outputPath('cat-mode-word-proof.docx');
  await (await download).saveAs(path);
  const archive = unzipSync(await readFile(path));
  const xml = strFromU8(archive['word/document.xml']);
  expect(xml).toContain('signed schedule');
  expect(xml).not.toContain('updated schedule');
  expect(xml).toContain('provide reasonable access');
  expect(xml).not.toContain('provide electronic access');
  expect(xml).toContain('The notice');
  expect(xml).not.toMatch(/<w:del [^>]*>(?:(?!<\/w:del>).)*The notice/s);
  expect(xml).toMatch(/<w:del [^>]*w:author="Redline Cat"[^>]*>(?:(?!<\/w:del>).)*must include/s);
  expect(xml).toMatch(/<w:ins [^>]*w:author="Redline Cat"[^>]*>(?:(?!<\/w:ins>).)*records listed in the retention schedule/s);
  expect(xml).toContain('REF DeliverySchedule');
  expect(archive['word/numbering.xml']).toBeDefined();
  expect(archive['word/footnotes.xml']).toBeDefined();
  expect(strFromU8(archive['word/comments.xml'])).toContain('Cat Mode proof');

  await page.goto('/open/');
  await page.locator('input[type=file]').setInputFiles(path);
  await expect(page.locator('#changes-count')).toHaveText('5');
  await expect(page.getByRole('button', { name: 'Laser Cat Mode', exact: true })).toBeHidden();
  await expect(page.locator('#editor [data-track-change-ids]').filter({ hasText: 'records listed in' }).first()).toBeAttached();
});

test('the desktop rail leads with play and returns to the same target after reviewing a shot', async ({ page }) => {
  await page.setViewportSize({ width: 952, height: 948 });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Laser Cat Mode' });
  const dock = page.getByRole('region', { name: 'Cat Mode controls' });
  const panel = page.locator('#review-panel');
  const rail = page.locator('.review-rail');
  const fire = page.getByRole('button', { name: 'Fire', exact: true });
  const reviewShot = page.getByRole('button', { name: 'Review shot' });
  const back = page.getByRole('button', { name: 'Back to Cat Mode' });
  await expect(toggle).toHaveText('');
  await expect(toggle).toHaveAttribute('title', 'Laser Cat Mode');
  await expect(toggle.locator('img')).toBeVisible();
  await expect(page.locator('#changes-count')).toHaveText('3');
  const before = await rail.boundingBox();
  await toggle.click();
  await expect(dock).toBeFocused();
  await expect(panel).toBeHidden();
  await expect(fire).toHaveAttribute('aria-busy', 'false');
  expect((await rail.boundingBox())?.width).toBe(before?.width);
  expect((await fire.boundingBox())?.y).toBeLessThan(310);
  await expect(page.locator('#cat-keys')).toBeInViewport();
  await expect(page.locator('#cat-keys')).toContainText('Each shot adds a tracked change.');
  await expect(reviewShot).toBeHidden();
  await expect(page.locator('#cat-before')).toHaveText('updated schedule');
  await expect(page.locator('#cat-target')).toBeVisible();

  await page.keyboard.press('Space');
  await expect(page.locator('#cat-progress')).toHaveText('1 edit');
  await expect(page.locator('#cat-message')).toHaveText('Tracked change added.');
  await expect(page.locator('#cat-before')).toHaveText('The notice');
  await expect(panel).toBeHidden();
  await expect(reviewShot).toBeEnabled();
  await reviewShot.click();
  await expect(dock).toBeHidden();
  await expect(page.locator('#review-title')).toBeFocused();
  await review(page, 'updated schedule', 'signed schedule');
  await expect(page.locator('#change-author')).toHaveText('Redline Cat');
  const theme = await panel.evaluate(node => getComputedStyle(node).backgroundColor);
  await page.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.locator('#review-status')).toHaveText('Change accepted.');
  await expect(panel).toHaveCSS('background-color', theme);
  await back.click();
  await expect(dock).toBeFocused();
  await expect(page.locator('#cat-position')).toHaveText('1 of 3');
  await expect(page.locator('#cat-before')).toHaveText('The notice');
  await expect(reviewShot).toBeHidden();
  await expect(fire).toHaveAttribute('aria-busy', 'false');

  await page.setViewportSize({ width: 780, height: 460 });
  await expect(fire).toBeInViewport();
  await expect(page.locator('#cat-keys')).toBeInViewport();
  await fire.click();
  await expect(page.locator('#cat-progress')).toHaveText('2 edits');
  await expect(reviewShot).toBeInViewport();
  await reviewShot.click();
  await review(page, 'The notice', '');
  const reject = page.getByRole('button', { name: 'Reject', exact: true });
  await expect(reject).toBeInViewport();
  await reject.click();
  await expect(page.locator('#review-status')).toHaveText('Change rejected.');
  await expect(panel).toHaveCSS('background-color', theme);
  await back.click();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#cat-position')).toHaveText('2 of 3');
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(panel).toBeVisible();
});

test('phone dock stays reachable, yields to the review sheet, and does not start typing', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL, httpCredentials,
    viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('#changes-count')).toHaveText('3');
  await page.getByRole('button', { name: 'Laser Cat Mode', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toBeEnabled();
  const buttons = page.locator('.cat-actions button:visible, .cat-header button:visible');
  for (const control of await buttons.all()) {
    const box = await control.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
    await expect(control).toBeInViewport();
  }
  expect(await page.locator('#editor :focus').count()).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const up = page.getByRole('button', { name: 'Previous target' });
  const down = page.getByRole('button', { name: 'Next target' });
  await up.tap();
  await expect(page.locator('#cat-position')).toHaveText('3 of 3');
  await expect(page.locator('#cat-location')).toContainText('Exhibit A');
  await expect(page.locator('#cat-scene')).toBeVisible();
  await down.tap();
  await expect(page.locator('#cat-position')).toHaveText('1 of 3');
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toBeEnabled();
  await page.locator('#cat-dock').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#cat-position')).toHaveText('2 of 3');
  await up.tap();
  await expect(page.locator('#cat-position')).toHaveText('1 of 3');

  await page.setViewportSize({ width: 740, height: 390 });
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toBeInViewport();
  expect(await page.locator('#editor :focus').count()).toBe(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Fire', exact: true }).tap();
  await expect(page.locator('#cat-progress')).toHaveText('1 edit');
  await expect(page.locator('#cat-beam')).toBeHidden();
  await down.tap();
  await expect(page.locator('#cat-position')).toHaveText('2 of 3');
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toBeEnabled();
  await up.tap();
  await expect(page.locator('#cat-position')).toHaveText('1 of 3');
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toBeEnabled();
  await expect(page.locator('#cat-before')).toHaveText('The notice');
  await expect(page.locator('#cat-scene')).toBeVisible();
  expect(await page.locator('#editor :focus').count()).toBe(0);
  await page.locator('#cat-review').tap();
  await expect(page.locator('#cat-dock')).toBeHidden();
  await expect(page.locator('#review-panel')).toBeVisible();
  await review(page, 'updated schedule', 'signed schedule');
  await expect(page.getByRole('button', { name: 'Accept', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Reject', exact: true }).tap();
  await expect(page.locator('#review-status')).toHaveText('Change rejected.');
  await expect(page.locator('#review-panel')).toHaveAttribute('data-cat-ink', '');
  await review(page, '90 days', '60 days');
  await page.locator('#comments-tab').tap();
  await expect(page.locator('#review-panel')).toHaveAttribute('data-cat-ink', '');
  await expect(page.locator('#comment-thread')).toContainText('Which licenses require written consent');
  await page.getByRole('button', { name: 'Close review' }).tap();
  await expect(page.locator('#review-panel')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Laser Cat Mode', exact: true })).toBeFocused();

  await page.getByRole('button', { name: 'Laser Cat Mode', exact: true }).tap();
  await expect(page.locator('#cat-position')).toHaveText('1 of 3');
  await expect(page.locator('#cat-fire')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#cat-review')).toBeHidden();
  await expect(page.locator('#cat-scene')).toBeVisible();
  await page.locator('#cat-fire').evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
    button.click();
  });
  await expect(page.locator('#cat-progress')).toHaveText('3 edits');
  await expect(page.locator('#cat-fire')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#cat-before')).toHaveText('an');
  for (const total of [4, 5, 6]) {
    await page.getByRole('button', { name: 'Fire', exact: true }).tap();
    await expect(page.locator('#cat-progress')).toHaveText(`${total} edits`);
    await expect(page.locator('#cat-fire')).toHaveAttribute('aria-busy', 'false');
  }
  await expect(page.getByRole('button', { name: 'Line cleared' })).toBeDisabled();
  await expect(page.locator('#cat-review')).toBeVisible();
  await down.tap();
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toBeEnabled();
  await expect(page.locator('#cat-before')).toHaveText('provide reasonable access');

  await context.close();
});

test('the laser plays once per confirmed shot, mute persists, and blocked audio leaves review working', async ({ page }) => {
  await page.addInitScript(() => {
    let shots = 0;
    Object.defineProperty(window, 'laserShots', { get: () => shots });
    const node = () => ({
      connect: () => node(), disconnect() {}, value: 0,
      setValueAtTime() {}, exponentialRampToValueAtTime() {},
    });
    class AudioProbe {
      currentTime = 0;
      state = 'running';
      destination = node();
      createGain() { return { ...node(), gain: node() }; }
      createOscillator() {
        return { ...node(), frequency: node(), start: () => { shots++; }, stop() {}, addEventListener() {} };
      }
      async close() {}
    }
    Object.defineProperty(window, 'AudioContext', { value: AudioProbe, configurable: true });
  });
  await start(page);
  const sound = page.getByRole('button', { name: 'Laser sound' });
  const count = () => page.evaluate(() => Reflect.get(window, 'laserShots'));
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  expect(await count()).toBe(0);
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await expect(page.locator('#cat-progress')).toHaveText('1 edit');
  expect(await count()).toBe(1);
  await sound.click();
  await expect(sound).toHaveText('Sound off');
  await page.getByRole('button', { name: 'Next target' }).click();
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await expect(page.locator('#cat-progress')).toHaveText('2 edits');
  expect(await count()).toBe(1);

  await start(page);
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => {
    Object.defineProperty(window, 'AudioContext', { value: class { constructor() { throw Error('Unavailable'); } } });
  });
  await sound.click();
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await expect(page.locator('#cat-progress')).toHaveText('1 edit');
  await review(page, 'updated schedule', 'signed schedule');
  expect(await count()).toBe(0);
});
test('an ambiguous authored phrase cannot produce a redline', async ({ page }) => {
  const parts = unzipSync(await readFile('public/fixtures/northstar-acquisition.docx'));
  parts['word/document.xml'] = strToU8(strFromU8(parts['word/document.xml']).replace(
    'The Buyer will deliver the purchase price',
    'The Buyer will deliver an updated schedule and the purchase price',
  ));
  const amended = Buffer.from(zipSync(parts));
  await page.route('**/fixtures/northstar-acquisition.docx', (route) =>
    route.fulfill({ body: amended, contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
  );
  await page.goto('/');
  await expect(page.locator('#changes-count')).toHaveText('3');
  await page.getByRole('button', { name: 'Laser Cat Mode', exact: true }).click();
  await expect(page.locator('#cat-message')).toContainText(/occurs more than once|unavailable/);
  await expect(page.getByRole('button', { name: 'Fire', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Aim', exact: true }).click();
  await expect(page.locator('#cat-message')).toContainText(/occurs more than once|unavailable/);
  await expect(page.locator('#changes-count')).toHaveText('3');
});

test('a concurrent Word decision invalidates an aimed shot until it is resolved again', async ({ page }) => {
  await start(page);
  await expect(page.locator('#cat-fire')).toHaveAttribute('aria-busy', 'false');
  // Run the real decision handler while play owns the rail to simulate a concurrent revision.
  await page.locator('#accept').evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator('#changes-count')).toHaveText('2');
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await expect(page.locator('#cat-message')).toContainText('changed before firing');
  await expect(page.locator('#cat-progress')).toHaveText('0 edits');
  await expect(page.locator('#changes-count')).toHaveText('2');
  await page.getByRole('button', { name: 'Aim', exact: true }).click();
  await expect(page.locator('#cat-fire')).toHaveAttribute('aria-busy', 'false');
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await expect(page.locator('#cat-progress')).toHaveText('1 edit');
});

test('follow-up shots skip a word range with a native comment anchor', async ({ page }) => {
  const parts = unzipSync(await readFile('public/fixtures/northstar-acquisition.docx'));
  const withoutAnchor = strFromU8(parts['word/document.xml']).replace(/<w:comment(?:RangeStart|RangeEnd|Reference)\b[^>]*\/>/g, '');
  const marked = '<w:commentRangeStart w:id="0"/><w:r><w:t>The notice</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r>';
  const document = withoutAnchor.replace('The notice must include', `</w:t></w:r>${marked}<w:r><w:t xml:space="preserve"> must include`);
  parts['word/document.xml'] = strToU8(document);
  await page.route('**/fixtures/northstar-acquisition.docx', (route) =>
    route.fulfill({ body: Buffer.from(zipSync(parts)), contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
  );
  await start(page);
  const mark = page.locator('#editor [data-comment-ids]').filter({ hasText: 'The notice' });
  await expect(mark).toBeAttached();
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  // The neighboring run can also contain the zero-width comment reference.
  await expect(page.locator('#cat-fire')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('#cat-before')).toHaveText(/^(must include|an)$/);
  const nextWord = await page.locator('#cat-before').textContent();
  await page.getByRole('button', { name: 'Fire', exact: true }).click();
  await review(page, nextWord!, '');
  await expect(mark).toBeAttached();
});
