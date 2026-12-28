import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 4321);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  timeout: 45_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:' + port,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: './node_modules/.bin/wrangler pages dev dist --ip 127.0.0.1 --port ' + port,
    url: 'http://127.0.0.1:' + port + '/',
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: 'false' },
    stdout: 'pipe',
  },
});
