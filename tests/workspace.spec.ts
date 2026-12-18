import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

test('iOS can cancel and retry DOCX export without losing the open review', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone)' });
    Object.defineProperty(navigator, 'userActivation', { value: { isActive: true } });
    Object.defineProperty(navigator, 'canShare', { value: (data: ShareData) => data.files?.length === 1 });
    let launches = 0;
    Object.defineProperty(navigator, 'share', {
      value: async ({ files }: ShareData) => {
        const file = files?.[0];
        if (!file || file.name !== 'Northstar acquisition reviewed.docx' || !file.size) {
          throw new Error('Missing exported DOCX');
        }
        if (++launches === 1) throw new DOMException('Canceled', 'AbortError');
      },
    });
  });
  await page.goto('/');
  await expect(page.locator('#changes-count')).toHaveText('3');
  await page.getByRole('button', { name: 'Laser Cat Mode' }).tap();
  await page.getByRole('button', { name: 'Fire', exact: true }).tap();
  await expect(page.locator('#changes-count')).toHaveText('4');
  const workspace = page.url();
  await page.getByRole('button', { name: 'Download DOCX' }).tap();
  await expect(page.getByRole('button', { name: 'Save or share DOCX' })).toBeEnabled();
  await expect(page.locator('#doc-status')).toHaveText('Unsaved changes');
  await expect(page.locator('#doc-status')).toHaveCSS('clip-path', 'inset(50%)');
  await expect(page).toHaveURL(workspace);
  await page.getByRole('button', { name: 'Save or share DOCX' }).tap();
  await expect(page.locator('#notice')).toContainText('DOCX handed off');
  await expect(page.locator('#changes-count')).toHaveText('4');
  await expect(page).toHaveURL(workspace);
});

test('labels the font controls on the first opening of the mobile overflow', async ({ page }) => {
  await page.goto('/');
  const download = page.getByRole('button', { name: 'Download DOCX' });
  await expect(download).toBeEnabled();
  await page.evaluate(() => document.fonts.ready);
  const overflow = page.getByRole('button', { name: 'Overflow items' });
  await overflow.tap();
  const menu = page.getByRole('menu', { name: 'Overflow items' });
  const family = menu.getByRole('combobox', { name: 'Font family' });
  const size = menu.getByRole('combobox', { name: 'Font size' });
  await expect(family).toBeVisible();
  await expect(size).toBeVisible();
  await expect(family).toHaveAttribute('placeholder', 'Font');
  await expect(size).toHaveAttribute('placeholder', 'Size');
  await expect(family).toHaveValue('');
  await expect(size).toHaveValue('');
  expect(await size.evaluate((input: HTMLInputElement) => {
    const fieldStyle = getComputedStyle(input);
    const placeholderStyle = getComputedStyle(input, '::placeholder');
    const canvas = document.createElement('canvas').getContext('2d')!;
    canvas.font = `${placeholderStyle.fontSize} ${placeholderStyle.fontFamily}`;
    const available = input.clientWidth - parseFloat(fieldStyle.paddingLeft) - parseFloat(fieldStyle.paddingRight);
    return available >= canvas.measureText(input.placeholder).width;
  })).toBe(true);
  await page.reload();
  await expect(download).toBeEnabled();
  await page.locator('#editor').getByText('At Closing, the Seller will transfer', { exact: false }).first().tap();
  await overflow.tap();
  await expect(family).toHaveValue(/\S/);
  await expect(size).toHaveValue(/^\d/);
});

test('the Redline Desk mark returns to the introduction from either editor', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Powered by SuperDoc' })).toHaveAttribute('href', 'https://www.superdoc.dev/');
  const home = page.getByRole('link', { name: 'Redline Desk home' });
  await home.tap();
  await expect(page.getByRole('heading', { name: 'Take a pass at the deal.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Powered by SuperDoc' })).toHaveAttribute('href', 'https://www.superdoc.dev/');
  await page.getByRole('link', { name: 'Open your own DOCX' }).tap();
  await expect(page.getByRole('button', { name: 'Choose a DOCX' })).toBeVisible();
  await home.tap();
  await expect(page.getByRole('heading', { name: 'Take a pass at the deal.' })).toBeVisible();
});

test('the landing footer reaches the viewport edge when the page is short', async ({ page }) => {
  await page.setViewportSize({ width: 951, height: 956 });
  await page.goto('/review/');
  await page.evaluate(() => document.fonts.ready);
  const footer = page.getByRole('contentinfo');
  await expect(footer).toBeInViewport();
  const desktop = await footer.boundingBox();
  expect(desktop!.y + desktop!.height).toBeCloseTo(956);

  await page.setViewportSize({ width: 390, height: 660 });
  await expect(page.getByRole('heading', { name: 'Take a pass at the deal.' })).toBeInViewport();
  await footer.scrollIntoViewIfNeeded();
  await expect(footer).toBeInViewport();
  expect(await page.evaluate(() => (
    document.scrollingElement!.scrollTop > 0
    && document.querySelector('footer')!.getBoundingClientRect().bottom <= window.innerHeight + 1
  ))).toBe(true);
});

test('footer links keep the workspace in its original tab', async ({ page, context }) => {
  for (const path of ['/', '/open/', '/review/']) {
    await page.goto(path);
    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('link', { name: 'Powered by SuperDoc' })).toHaveCSS('text-decoration-line', 'none');
    const resources = footer.getByRole('navigation', { name: 'Project resources' });
    await expect(resources.getByRole('link', { name: 'Sample DOCX' })).toHaveAttribute('download', '');
    await expect(resources.getByRole('link', { name: 'Documentation' })).toHaveAttribute('href', 'https://docs.superdoc.dev/');
    await expect(resources.getByRole('link', { name: 'Source code' })).toBeVisible();
    await expect(footer.locator('a:not([target="_blank"])')).toHaveCount(0);
  }

  await page.goto('/');
  await expect(page.locator('#version')).toHaveText(/^SuperDoc \d+\.\d+\.\d+$/);
  await expect(page.locator('#engine-version')).toHaveText(/^DOCX engine \d+\.\d+\.\d+$/);
  await expect(page.locator('#engine-version')).toHaveCSS('clip-path', 'inset(50%)');
  await page.goto('/review/');

  await context.route('https://www.superdoc.dev/', (route) => route.fulfill({ body: 'SuperDoc home' }));
  const opening = context.waitForEvent('page');
  await page.getByRole('link', { name: 'Powered by SuperDoc' }).tap();
  const nextTab = await opening;
  await expect(nextTab).toHaveURL('https://www.superdoc.dev/');
  await expect(page).toHaveURL(/\/review\/$/);
});
