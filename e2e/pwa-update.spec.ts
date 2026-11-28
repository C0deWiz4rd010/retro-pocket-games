import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { launchGame } from './helpers';
import { seedApp } from './seed';

test('a waiting service worker updates only after leaving the game and confirming', async ({
  page,
  baseURL,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'The production Workbox update flow is verified in Chromium.',
  );
  if (!baseURL) throw new Error('Expected a production preview URL');
  let version = 1;
  const server = createServer(async (req, res) => {
    try {
      const upstream = new URL(req.url ?? '/', baseURL);
      const response = await fetch(upstream);
      const type = response.headers.get('content-type');
      if (type) res.setHeader('content-type', type);
      res.setHeader('cache-control', 'no-store');
      res.statusCode = response.status;
      if (upstream.pathname.endsWith('/sw.js')) {
        res.end((await response.text()) + '\n// browser-test version ' + version);
      } else {
        res.end(Buffer.from(await response.arrayBuffer()));
      }
    } catch {
      res.statusCode = 502;
      res.end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected an allocated TCP port');
  try {
    await seedApp(page, {
      settings: { locale: 'en', a11y: { reducedMotion: true } },
      skipIntro: true,
    });
    const url = new URL(baseURL);
    url.port = String(address.port);
    await page.goto(url.href);
    await expect(page.getByRole('searchbox')).toBeVisible();
    await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    await launchGame(page, 'snake', false);

    version = 2;
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await page.waitForFunction(async () => Boolean((await navigator.serviceWorker.ready).waiting));
    await expect(page.locator('[data-pwa-update]')).toHaveCount(0);
    await page.evaluate(() => {
      location.hash = '#/';
    });

    const notice = page.locator('[data-pwa-update]');
    await expect(notice).toBeVisible();
    const navigation = page.waitForEvent('load', { timeout: 25_000 });
    await notice.locator('button.btn--primary').click();
    await navigation;
    await expect(page.getByRole('searchbox')).toBeVisible();
    await expect(notice).toHaveCount(0);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
