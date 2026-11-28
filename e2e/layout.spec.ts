import { expect, test } from '@playwright/test';
import { VIEWPORTS, bootApp, launchGame } from './helpers';
import { seedApp } from './seed';

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

for (const skin of ['launcher', 'console']) {
  for (const [name, size] of Object.entries(VIEWPORTS)) {
    test(`in-game HUD and controls fit the screen @ ${skin} ${name}`, async ({ page }) => {
      await page.setViewportSize(size);
      await seedApp(page, { settings: { skin }, skipIntro: true });
      await bootApp(page);
      await launchGame(page, 'tetris', false); // D-pad + two action buttons

      const boxes = await page.evaluate(() => {
        const rect = (e: Element): Box => {
          const r = e.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        };
        const screen = document.querySelector('.screen');
        const dpad = document.querySelector('.touch .dpad');
        const actions = document.querySelector('.touch .actionbtns');
        const hud = [...document.querySelectorAll('.hud > *')].filter(
          (e) => (e as HTMLElement).offsetParent !== null,
        );
        return {
          screen: rect(screen!),
          dpad: dpad ? rect(dpad) : null,
          actions: actions ? rect(actions) : null,
          hud: hud.map(rect),
          pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });

      const inside = (b: Box): void => {
        expect(b.left).toBeGreaterThanOrEqual(boxes.screen.left - 1);
        expect(b.right).toBeLessThanOrEqual(boxes.screen.right + 1);
      };
      expect(boxes.pageOverflow).toBeLessThanOrEqual(0);
      for (const b of boxes.hud) inside(b);
      expect(boxes.dpad).not.toBeNull();
      expect(boxes.actions).not.toBeNull();
      inside(boxes.dpad!);
      inside(boxes.actions!);
      // The two pads must not overlap each other.
      expect(boxes.dpad!.right).toBeLessThanOrEqual(boxes.actions!.left + 1);
    });
  }
}

for (const shell of ['brick', 'slim', 'wide', 'tv'] as const) {
  test('console control and safe area fit the ' + shell + ' shell', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedApp(page, {
      settings: {
        skin: 'console',
        shell,
        controls: { touchLayout: 'left', touchScale: 1.2 },
        a11y: { reducedMotion: true, highContrast: true, largeTargets: true },
      },
      skipIntro: true,
    });
    await bootApp(page);
    await expect(page.locator('html')).toHaveAttribute('data-shell', shell);
    await launchGame(page, 'minesweeper', false);
    await expect(page.locator('.touch-assist')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.hud')).toBeInViewport({ ratio: 1 });
    const canvas = await page.locator('canvas').boundingBox();
    expect(canvas).not.toBeNull();
    await page.mouse.click(canvas!.x + canvas!.width / 2, canvas!.y + canvas!.height / 2);
    await expect(page.locator('.hud__score')).not.toHaveText('0');
    await page
      .locator('.hud')
      .getByRole('button', { name: 'Pause', exact: true })
      .click({ timeout: 7500 });
    await expect(page.getByRole('dialog')).toBeVisible();
  });
}
