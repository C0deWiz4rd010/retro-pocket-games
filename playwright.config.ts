import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.PW_PORT ?? 4173);
const browserName =
  process.env.PW_ENGINE === 'firefox' || process.env.PW_ENGINE === 'webkit'
    ? process.env.PW_ENGINE
    : 'chromium';
const url = 'http://127.0.0.1:' + PORT + '/retro-pocket-games/';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: url,
    browserName,
    channel:
      browserName === 'chromium' ? (process.env.PW_CHANNEL ?? 'chrome') || undefined : undefined,
    launchOptions:
      browserName === 'chromium'
        ? {
            args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
          }
        : undefined,
  },
  webServer: {
    command: 'npm run build && npx vite preview --host 127.0.0.1 --port ' + PORT + ' --strictPort',
    url,
    reuseExistingServer: true,
    timeout: 240_000,
  },
});
