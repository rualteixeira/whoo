import { defineConfig, devices } from '@playwright/test';

const PORTA_API = 3100;
const PORTA_WEB = 5174;

// A API de e2e cria a sua própria base temporária com dados fictícios e apaga-a no fim.
export default defineConfig({
  testDir: 'e2e',
  globalTeardown: './e2e/limpeza-global.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['junit', { outputFile: 'test-results/e2e.xml' }]] : 'list',
  use: { baseURL: `http://127.0.0.1:${PORTA_WEB}`, trace: 'retain-on-failure', locale: 'pt-PT' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } },
    {
      name: 'telemovel',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @whoo/api servidor:e2e',
      url: `http://127.0.0.1:${PORTA_API}/api/v1/saude`,
      env: { WHOO_PORTA_E2E: String(PORTA_API) },
      reuseExistingServer: false,
      timeout: 120_000,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
    {
      // Noutra porta e com cache própria: pode correr ao lado do `pnpm dev`, que o Vite 8 bloquearia.
      command: 'pnpm exec vite --bypass-lock',
      url: `http://127.0.0.1:${PORTA_WEB}`,
      env: {
        WHOO_API_URL: `http://127.0.0.1:${PORTA_API}`,
        WHOO_WEB_PORTA: String(PORTA_WEB),
        WHOO_VITE_CACHE: 'node_modules/.vite-e2e',
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
