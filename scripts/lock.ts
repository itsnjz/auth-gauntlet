/** Usage: node scripts/lock.ts check | update */
import { createHash } from 'node:crypto';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const lockFile = new URL('gauntlet.lock.json', root);

/** Every file that decides whether a case passes. Your own config is meant to change. */
function currentHashes(): Record<string, string> {
  const files = globSync(['src/**/*.ts', 'tests/**/*.ts', 'scripts/*.ts', 'playwright.config.ts'], {
    cwd: fileURLToPath(root),
  }).map((file) => file.replaceAll('\\', '/'));
  return Object.fromEntries(
    files.sort().map((file) => {
      // Git may check files out with CRLF on Windows. That is not an edit.
      const content = readFileSync(new URL(file, root), 'utf8').replaceAll('\r\n', '\n');
      return [file, createHash('sha256').update(content).digest('hex')];
    }),
  );
}

export function findChanges(): string[] {
  const locked: Record<string, string> = JSON.parse(readFileSync(lockFile, 'utf8'));
  const current = currentHashes();
  return [...new Set([...Object.keys(locked), ...Object.keys(current)])].flatMap((file) => {
    if (!current[file]) return [`${file} was deleted`];
    if (!locked[file]) return [`${file} was added`];
    return current[file] === locked[file] ? [] : [`${file} was edited`];
  });
}

if (import.meta.main) {
  if (process.argv[2] === 'update') {
    writeFileSync(lockFile, `${JSON.stringify(currentHashes(), null, 2)}\n`);
    console.log('gauntlet.lock.json updated. A person should review this change.');
  } else {
    const changes = findChanges();
    console.log(changes.length === 0 ? 'No test was changed.' : changes.join('\n'));
    process.exitCode = changes.length === 0 ? 0 : 1;
  }
}
