/**
 * Tests the tests. Starts the demo app once per planted bug and checks that the cases meant to
 * catch it really fail, and that they fail on an assertion instead of a crash.
 * Usage: node scripts/prove.ts [bug name ...]
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bugs, isBugName, type BugName } from '../demo/bugs.ts';
import { caseIds, type CaseId } from '../src/catalog.ts';
import type { GauntletReport } from '../src/reporter.ts';

/** The demo app runs over plain HTTP, so no bug in it can trip this case. */
const unproven: readonly CaseId[] = ['WEB-04'];

const parallel = 6;
const firstPort = 4200;

type Verdict = {
  readonly bug: BugName;
  readonly id: CaseId;
  readonly problem?: string;
  readonly saw?: string;
};

function runCases(
  ids: string,
  port: number,
  reportDirectory: string,
  extra: Record<string, string>,
): Promise<string> {
  const child = spawn(
    process.execPath,
    ['node_modules/@playwright/test/cli.js', 'test', '--grep', `\\[(${ids})\\]`],
    {
      env: {
        ...process.env,
        GAUNTLET_CONFIG: 'demo/gauntlet.config.ts',
        GAUNTLET_PARTIAL: '1',
        GAUNTLET_REPORT_DIR: reportDirectory,
        PORT: String(port),
        ...extra,
      },
    },
  );
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
  return new Promise((resolve) => child.on('close', () => resolve(output)));
}

async function judge(bug: BugName, port: number): Promise<Verdict[]> {
  const directory = mkdtempSync(join(tmpdir(), 'gauntlet-'));
  try {
    const output = await runCases(bugs[bug].breaks.join('|'), port, directory, { DEMO_BUG: bug });
    let report: GauntletReport;
    try {
      report = JSON.parse(readFileSync(join(directory, 'report.json'), 'utf8'));
    } catch {
      return bugs[bug].breaks.map((id) => ({ bug, id, problem: `no report\n${output}` }));
    }
    return bugs[bug].breaks.map((id): Verdict => {
      const outcome = report[id];
      if (outcome.kind !== 'failed') return { bug, id, problem: `the case ${outcome.kind}` };
      const saw = outcome.message.split('\n').slice(0, 1).join('').slice(0, 160);
      if (/expect(\.poll)?\(/.test(outcome.message)) return { bug, id, saw };
      return { bug, id, problem: `failed without an assertion: ${outcome.message}` };
    });
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

/** Cases that pass on a server with no auth at all. Any case in this list proves nothing. */
async function fooledByBlankServer(status: string, port: number): Promise<CaseId[]> {
  const directory = mkdtempSync(join(tmpdir(), 'gauntlet-'));
  try {
    const extra = { DEMO_SERVER: 'demo/blank-server.ts', BLANK_STATUS: status };
    await runCases('.*', port, directory, extra);
    const report: GauntletReport = JSON.parse(readFileSync(join(directory, 'report.json'), 'utf8'));
    return caseIds.filter((id) => report[id].kind === 'passed');
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 5 });
  }
}

const wanted = process.argv.slice(2).filter(isBugName);
const everyBug = wanted.length === 0;
const queue = everyBug ? Object.keys(bugs).filter(isBugName) : [...wanted];
const total = queue.length;
const verdicts: Verdict[] = [];

await Promise.all(
  Array.from({ length: parallel }, async (_, worker) => {
    for (let bug = queue.shift(); bug; bug = queue.shift()) {
      for (const verdict of await judge(bug, firstPort + worker)) {
        verdicts.push(verdict);
        const result = verdict.problem
          ? `MISSED (${verdict.problem})`
          : `caught. ${verdict.saw ?? ''}`;
        console.log(`${verdict.id.padEnd(9)} ${bug}: ${result}`);
      }
    }
  }),
);

const fooled: string[] = [];
if (everyBug) {
  const statuses = ['200', '404'];
  const results = await Promise.all(statuses.map((s, i) => fooledByBlankServer(s, firstPort + i)));
  statuses.forEach((status, index) => {
    const ids = results[index] ?? [];
    fooled.push(...ids);
    console.log(`Blank server answering ${status}: ${ids.length} hollow passes ${ids.join(', ')}`);
  });
}

const missed = verdicts.filter((verdict) => verdict.problem);
const caught = new Set(verdicts.filter((verdict) => !verdict.problem).map(({ id }) => id));
const neverFailed = caseIds.filter((id) => !caught.has(id) && !unproven.includes(id));
const summary = `${total} bugs planted, ${missed.length} misses. ${caught.size} of ${caseIds.length} cases were seen to fail.`;
console.log(`\n${summary}`);

if (everyBug) {
  if (neverFailed.length > 0) console.log(`Never seen to fail: ${neverFailed.join(', ')}`);
  const rows = Object.entries(bugs).map(([name, { breaks, what }]) => {
    const results = breaks.map((id) => {
      const ok = verdicts.some((v) => v.bug === name && v.id === id && !v.problem);
      return `${id} ${ok ? 'failed' : '**did not fail**'}`;
    });
    return `| \`${name}\` | ${what.replaceAll('|', '\\|').replaceAll('<', '&lt;')} | ${results.join(', ')} |`;
  });
  writeFileSync(
    'docs/PROOF.md',
    [
      '# Proof that the tests can fail',
      '',
      'Written by `pnpm prove`. It starts the demo app once for each bug below and runs the cases',
      'that should notice. A case counts only when it fails on an assertion.',
      '',
      'This shows that a case can fail, for these bugs in this demo app. It does not show that the case',
      'catches every form of the same mistake.',
      '',
      `**${summary}**`,
      '',
      `The suite also runs against two servers with no auth at all, one that answers 200 to everything`,
      `and one that answers 404. No case should pass there. **Cases that passed: ${fooled.length}.**`,
      '',
      `Not proven here: ${unproven.join(', ')}. The demo app runs over plain HTTP, so no planted bug can trip it.`,
      '',
      '| Bug | What it does | Cases |',
      '| --- | --- | --- |',
      ...rows,
      '',
    ].join('\n'),
  );
}
process.exitCode =
  missed.length + fooled.length > 0 || (everyBug && neverFailed.length > 0) ? 1 : 0;
