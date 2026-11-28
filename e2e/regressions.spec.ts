import { expect, test } from '@playwright/test';
import { bootApp, launchGame, trackErrors } from './helpers';
import { seedApp } from './seed';

test('mobile search, library links and Daily landing work together', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedApp(page, {
    settings: { locale: 'de', a11y: { reducedMotion: true } },
    skipIntro: true,
  });
  const errors = trackErrors(page);
  await bootApp(page);
  await expect(page.getByRole('searchbox')).toBeInViewport({ ratio: 1 });
  const tile = page.locator('.tile').first();
  const cover = tile.locator('.tile__cover-art');
  const title = tile.locator('.tile__title');
  await expect(cover).toBeVisible();
  await expect(title).toBeVisible();
  const artworkLoaded = await cover.evaluate(async (node) => {
    const url = getComputedStyle(node).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1];
    if (!url) return false;
    const image = new Image();
    image.src = url;
    await image.decode();
    return image.naturalWidth > 0;
  });
  expect(artworkLoaded).toBe(true);
  await expect(tile.locator('.tile__badges, .tile__play, .tile__stats')).toHaveCount(0);
  const coverBox = await cover.boundingBox();
  const titleBox = await title.boundingBox();
  expect(coverBox!.y + coverBox!.height).toBeLessThan(titleBox!.y);
  await page.locator('.bottom-nav a[href="#/library"]').click();
  await expect(page).toHaveURL(/#\/library$/);
  await expect(page.locator('.bottom-nav a[href="#/library"]')).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.locator('.bottom-nav a[href="#/daily"]').click();
  await expect(page.locator('.daily-sheet h1')).toBeVisible();
  await expect(page.getByText('Tagesbestwert', { exact: true })).toBeVisible();
  await expect(page.getByText('Aktuelle Serie', { exact: true })).toBeVisible();
  await expect(page.locator('.hud')).toHaveCount(0);
  await page.locator('.daily-sheet .btn--primary').click();
  await expect(page.locator('.hud')).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('navigating away cancels a pending cartridge launch', async ({ page }) => {
  await seedApp(page, {
    settings: { locale: 'en', a11y: { reducedMotion: false } },
    skipIntro: true,
  });
  const errors = trackErrors(page);
  await bootApp(page);
  await page.evaluate(() => {
    location.hash = '#/play/snake';
  });
  await page.locator('.start-actions .btn--primary').click();
  await expect(page.locator('.start-countdown')).toBeVisible();
  await page.evaluate(() => {
    location.hash = '#/settings';
  });
  await expect(page.locator('.topbar__title')).toHaveText(/^settings$/i);
  await page.waitForTimeout(1800);
  await expect(page.locator('.topbar__title')).toHaveText(/^settings$/i);
  await expect(page.locator('.hud')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a primed app reopens offline and starts a game', async ({ page, context, browserName }) => {
  await seedApp(page, { settings: { a11y: { reducedMotion: true } }, skipIntro: true });
  const errors = trackErrors(page);
  await bootApp(page);
  await page.waitForFunction(
    async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated',
  );
  expect(errors).toEqual([]);
  if (await page.evaluate(() => navigator.serviceWorker.controller === null)) {
    const controlledUrl = new URL(page.url());
    controlledUrl.searchParams.set('worker-ready', '1');
    await page.goto(controlledUrl.href, { waitUntil: 'domcontentloaded' });
  }
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('.tile').first()).toBeVisible({ timeout: 20_000 });
  await launchGame(page, 'snake', false);
  await expect(page.locator('canvas')).toBeVisible();
  // Firefox logs the old document's cancelled work on a deliberate reload.
  const unexpected = errors.filter(
    (error) =>
      browserName !== 'firefox' ||
      error !== 'console: [JavaScript Error: "InvalidStateError: Navigated away from page"]',
  );
  expect(unexpected).toEqual([]);
});
