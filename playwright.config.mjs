import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  timeout: 45_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4321',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: './node_modules/.bin/wrangler pages dev dist --port 4321 --ip 127.0.0.1',
    url: 'http://127.0.0.1:4321/',
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: 'false' },
    stdout: 'pipe',
  },
});
