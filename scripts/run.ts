/** Usage: node scripts/run.ts <config> [playwright options] */
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { findChanges } from './lock.ts';

const [configFile = 'gauntlet.config.ts', ...options] = process.argv.slice(2);

const changes = findChanges();
if (changes.length > 0) {
  console.error(
    `The tests are not the ones that were reviewed:\n- ${changes.join('\n- ')}\n\n` +
      'If a person approved this, run `pnpm lock` and commit gauntlet.lock.json.',
  );
  process.exit(1);
}

function run(...command: string[]): void {
  const { status } = spawnSync(process.execPath, command, {
    stdio: 'inherit',
    env: {
      ...process.env,
      GAUNTLET_CONFIG: configFile,
      // Set even when empty, so that a git-ignored .env file cannot turn it on unseen.
      GAUNTLET_PARTIAL: process.env['GAUNTLET_PARTIAL'] ?? '',
    },
  });
  if (status !== 0) process.exit(status ?? 1);
}

run('node_modules/typescript/bin/tsc', '--noEmit');

// The reporter is what notices missing cases, and `--reporter` replaces it. No report, no pass.
const directory = process.env['GAUNTLET_REPORT_DIR'] ?? 'gauntlet-report';
const reports = ['report.json', 'report.md'].map((file) => join(directory, file));
for (const report of reports) rmSync(report, { force: true });
run('node_modules/@playwright/test/cli.js', 'test', ...options);
if (!reports.every((report) => existsSync(report))) {
  console.error('No report was written, so nothing counted the cases. Remove --reporter.');
  process.exit(1);
}
