import { defineConfig } from '@playwright/test';
import { config } from './src/load-config.ts';

export default defineConfig({
  testDir: 'tests',
  // One worker: login timing and rate limits only mean something when nothing else is running.
  workers: 1,
  retries: 0,
  timeout: 120_000,
  forbidOnly: true,
  expect: { timeout: 5_000 },
  reporter: './src/reporter.ts',
  outputDir: process.env['GAUNTLET_REPORT_DIR']
    ? `${process.env['GAUNTLET_REPORT_DIR']}/artifacts`
    : 'test-results',
  use: { browserName: 'chromium', headless: true, actionTimeout: 5_000, navigationTimeout: 15_000 },
  ...(config.server && {
    webServer: {
      command: config.server.command,
      url: new URL('/', config.baseURL).href,
      env: config.server.env ?? {},
      reuseExistingServer: false,
      stdout: 'ignore' as const,
      stderr: 'pipe' as const,
    },
  }),
});
