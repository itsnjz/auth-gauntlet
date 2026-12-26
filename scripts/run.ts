/** Usage: node scripts/run.ts <config> [playwright options] */
import { spawnSync } from 'node:child_process';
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
    env: { ...process.env, GAUNTLET_CONFIG: configFile },
  });
  if (status !== 0) process.exit(status ?? 1);
}

run('node_modules/typescript/bin/tsc', '--noEmit');
run('node_modules/@playwright/test/cli.js', 'test', ...options);
