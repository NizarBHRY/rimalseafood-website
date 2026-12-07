import { test, expect, type Page } from '@playwright/test';

// The hero's liquid reveal (src/components/hero/LiquidReveal.tsx): a switch
// for everyone, a cursor trail on mouse devices, a scroll-driven waterline on
// touch screens, and nothing moving under reduced motion.

const sw = (page: Page) => page.getByRole('switch', { name: 'Show it cooked' });
const opacity = (page: Page, sel: string) => page.locator(sel).evaluate((el) => getComputedStyle(el).opacity);
/** Vertical offset of the water layer (the cooked photo), in px. */
const waterY = (page: Page) => page.locator('.reveal-water').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
/** Canvas alpha (0-255) at a point given as fractions of its size. */
const alphaAt = (page: Page, fx: number, fy: number) =>
  page.locator('.reveal-canvas').evaluate(
    (c: HTMLCanvasElement, [x, y]) => c.getContext('2d')!.getImageData(Math.round(c.width * x), Math.round(c.height * y), 1, 1).data[3],
    [fx, fy],
  );

test('the market-case photo is the eagerly loaded, high-priority hero image', async ({ page }) => {
  await page.goto('/');
  const img = page.locator('.reveal-before');
  await expect(img).toHaveAttribute('fetchpriority', 'high');
  await expect(img).not.toHaveAttribute('loading', 'lazy');
  await expect(page.locator('.reveal-water img')).toHaveAttribute('fetchpriority', 'low');
});

test('the menu and reservation calls to action lead the hero', async ({ page }) => {
  await page.goto('/');
  const ctas = page.locator('[data-hero] .btn-row > *');
  await expect(ctas.nth(0)).toHaveAttribute('href', '/menu');
  await expect(ctas.nth(1)).toHaveAttribute('href', /^tel:/);
  await expect(ctas.nth(1)).toContainText('Reserve');
});

test('the switch swaps the tag to "On your table"', async ({ page }) => {
  await page.goto('/');
  await expect(sw(page)).not.toBeChecked();
  expect(await opacity(page, '.reveal-tag-before')).toBe('1');
  await sw(page).check();
  await expect(sw(page)).toBeChecked();
  await expect.poll(() => opacity(page, '.reveal-tag-after')).toBe('1');
  await expect.poll(() => opacity(page, '.reveal-tag-before')).toBe('0');
});

test('the switch works by keyboard', async ({ page }) => {
  await page.goto('/');
  await sw(page).focus();
  await page.keyboard.press('Space');
  await expect(sw(page)).toBeChecked();
});

test.describe('mouse', () => {
  test.beforeEach(({ isMobile }) => test.skip(isMobile, 'mouse devices only'));

  test('hydrates, and the cursor trail paints the cooked photo, then evaporates', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.reveal[data-live]')).toHaveCount(1);
    const box = (await page.locator('.reveal-frame').boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 8 });
    await expect.poll(() => alphaAt(page, 0.6, 0.5)).toBeGreaterThan(200);
    // Far corner: untouched.
    expect(await alphaAt(page, 0.05, 0.95)).toBe(0);
    await page.mouse.move(1, 1);
    await expect.poll(() => alphaAt(page, 0.45, 0.45), { timeout: 3000 }).toBe(0);
  });

  test('the switch floods the whole frame and drains it again', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.reveal[data-live]')).toHaveCount(1);
    await sw(page).check();
    for (const [x, y] of [[0.02, 0.02], [0.98, 0.98], [0.5, 0.5]]) {
      await expect.poll(() => alphaAt(page, x, y)).toBe(255);
    }
    await sw(page).uncheck();
    await expect.poll(() => alphaAt(page, 0.5, 0.5)).toBe(0);
  });

  test('reduced motion: the island is not loaded and the switch is instant', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('astro-island[ssr]')).toHaveCount(1); // never hydrated
    await expect(page.locator('.reveal-canvas')).toHaveCount(0);
    // global.css cuts every transition to 0.01 ms under reduced motion.
    expect(parseFloat(await page.locator('.reveal-water').evaluate((el) => getComputedStyle(el).transitionDuration))).toBeLessThan(0.001);
    await sw(page).check();
    await expect.poll(() => waterY(page)).toBe(0);
  });
});

test.describe('touch', () => {
  test.beforeEach(({ isMobile }) => test.skip(!isMobile, 'touch devices only'));

  test('the island script is never downloaded', async ({ page }) => {
    const urls: string[] = [];
    page.on('request', (r) => urls.push(new URL(r.url()).pathname));
    await page.goto('/', { waitUntil: 'networkidle' });
    const island = page.locator('astro-island');
    const scripts = [await island.getAttribute('component-url'), await island.getAttribute('renderer-url')];
    expect(urls.filter((u) => scripts.includes(u))).toEqual([]);
    await expect(page.locator('astro-island[ssr]')).toHaveCount(1);
  });

  test('scrolling past the photo raises the waterline', async ({ page }) => {
    await page.goto('/');
    const frame = page.locator('.reveal-frame');
    const height = (await frame.boundingBox())!.height;
    // Photo top just under the top of the screen: it has crossed the screen.
    await frame.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 8));
    await expect.poll(() => waterY(page)).toBeLessThan(height * 0.1);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => waterY(page)).toBeGreaterThan(height * 0.5);
  });

  test('the switch fills the frame', async ({ page }) => {
    await page.goto('/');
    await sw(page).check();
    await expect.poll(() => waterY(page)).toBe(0);
  });
});

test.describe('no JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the switch still shows the cooked photo', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await sw(page).check();
    await expect.poll(() => waterY(page)).toBe(0);
  });
});
