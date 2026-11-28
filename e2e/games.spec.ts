import { expect, test } from '@playwright/test';
import { bootApp, gameIds, launchGame, leaveGame, trackErrors } from './helpers';
import { seedApp } from './seed';

const ALL_IDS = gameIds();
// GAME_IDS=pacman,tetris limits the run to specific games (handy while iterating on one game).
const ONLY = process.env.GAME_IDS?.split(',').filter(Boolean);
const IDS = ONLY?.length ? ALL_IDS.filter((id) => ONLY.includes(id)) : ALL_IDS;

test('registry parsing finds all games', () => {
  expect(ALL_IDS.length).toBeGreaterThanOrEqual(85);
});

test.describe('every game runs, pauses, restarts and tears down @catalogue', () => {
  test.setTimeout(IDS.length * 12_000);

  test('all games', async ({ page }) => {
    const errors = trackErrors(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await seedApp(page, { settings: { a11y: { reducedMotion: true } }, skipIntro: true });
    await bootApp(page);
    const failures: string[] = [];
    for (const id of IDS) {
      const before = errors.length;
      try {
        await launchGame(page, id, false);
        const hud = page.locator('.hud');
        await hud.evaluate((node) => node.setAttribute('data-before-restart', ''));
        await page.waitForTimeout(300);
        await page.keyboard.press('Escape');
        const pause = page.getByRole('dialog');
        await expect(pause).toBeVisible({ timeout: 2500 });
        await pause
          .locator('button')
          .filter({ hasText: /restart|retry|restart game/i })
          .first()
          .click({ timeout: 2500 });
        await expect(page.locator('.hud')).toBeVisible({ timeout: 4000 });
        await expect(pause).toHaveCount(0);
        await expect(hud).not.toHaveAttribute('data-before-restart', '');
        await leaveGame(page);
      } catch (e) {
        failures.push(`${id}: ${(e as Error).message.split('\n')[0]}`);
      }
      if (errors.length > before) failures.push(`${id}: ${errors.slice(before).join(' | ')}`);
    }
    expect(failures).toEqual([]);
  });
});
