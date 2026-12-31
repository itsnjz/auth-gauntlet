import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { caseIds, catalog, isCaseId, type CaseId } from './catalog.ts';
import { notRun } from './not-run.ts';

type Outcome =
  | { readonly kind: 'passed' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'waived' | 'notApplicable' | 'untestable'; readonly reason: string }
  | { readonly kind: 'missing' };

/** The shape of report.json. */
export type GauntletReport = Record<CaseId, Outcome>;

const headings = {
  failed: 'Failed',
  missing: 'Did not run',
  waived: 'Waived by the config',
  notApplicable: 'Not applicable according to the config',
  untestable: 'Not testable on this target',
  passed: 'Passed',
} as const satisfies Record<Outcome['kind'], string>;
const kinds = Object.keys(headings) as (keyof typeof headings)[];

const idOf = (test: TestCase) => /^\[([A-Z]+-\d+)\]/.exec(test.title)?.[1] ?? '';

function outcomeOf(test: TestCase, result: TestResult): Outcome {
  if (result.status === 'passed') return { kind: 'passed' };
  if (result.status !== 'skipped') {
    return {
      kind: 'failed',
      message: stripVTControlCharacters(result.error?.message ?? result.status),
    };
  }
  const annotations = [...result.annotations, ...test.annotations];
  for (const [kind, type] of Object.entries(notRun) as [keyof typeof notRun, string][]) {
    const match = annotations.find((annotation) => annotation.type === type);
    if (match) return { kind, reason: match.description ?? '' };
  }
  return { kind: 'missing' };
}

const detail = (outcome: Outcome): string => {
  if (outcome.kind === 'failed') return outcome.message.split('\n').slice(0, 12).join('\n');
  return 'reason' in outcome ? outcome.reason : '';
};

/**
 * Accounts for every case in the catalog. A case that did not run, for whatever reason, fails the
 * run, so deleting or filtering a test can never look like a pass.
 */
export default class GauntletReporter implements Reporter {
  readonly #outcomes = new Map<CaseId, Outcome>();

  onTestEnd(test: TestCase, result: TestResult): void {
    const id = idOf(test);
    if (!isCaseId(id)) return;
    const outcome = outcomeOf(test, result);
    // `--retries` and `--repeat-each` run a case again. A later pass must not hide a failure.
    if (this.#outcomes.get(id)?.kind !== 'failed') this.#outcomes.set(id, outcome);
    const mark = { passed: 'ok  ', failed: 'FAIL', missing: '????' };
    const label = outcome.kind in mark ? mark[outcome.kind as keyof typeof mark] : 'skip';
    console.log(`${label} ${id.padEnd(9)} ${catalog[id].title}`);
  }

  onError(error: { message?: string }): void {
    console.error(stripVTControlCharacters(error.message ?? 'Unknown error'));
  }

  async onEnd(result: FullResult): Promise<{ status: FullResult['status'] }> {
    const entries = caseIds.map(
      (id) => [id, this.#outcomes.get(id) ?? ({ kind: 'missing' } as const)] as const,
    );
    const inKind = (kind: Outcome['kind']) => entries.filter(([, o]) => o.kind === kind);

    const markdown = [
      '# Auth gauntlet report',
      '',
      '| Result | Cases |',
      '| --- | --- |',
      ...kinds.map((kind) => `| ${headings[kind]} | ${inKind(kind).length} |`),
      `| Total | ${entries.length} |`,
      '',
    ];
    for (const kind of kinds) {
      const rows = inKind(kind);
      if (rows.length === 0) continue;
      markdown.push(`## ${headings[kind]}`, '');
      for (const [id, outcome] of rows) {
        markdown.push(`- **${id}** (${catalog[id].severity}) ${catalog[id].title}`);
        const text = detail(outcome);
        if (outcome.kind === 'failed') markdown.push('', '  ```', ...indent(text), '  ```', '');
        else if (text) markdown.push(`  - ${text}`);
      }
      markdown.push('');
    }

    const directory = process.env['GAUNTLET_REPORT_DIR'] ?? 'gauntlet-report';
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'report.md'), markdown.join('\n'));
    writeFileSync(
      join(directory, 'report.json'),
      JSON.stringify(Object.fromEntries(entries), null, 2),
    );

    for (const kind of kinds) {
      if (kind === 'passed' || kind === 'missing') continue;
      for (const [id, outcome] of inKind(kind)) {
        console.log(`\n${headings[kind]}: ${id} ${catalog[id].title}`);
        console.log(indent(detail(outcome)).join('\n'));
      }
    }
    const missing = inKind('missing').length;
    console.log(
      `\n${kinds.map((kind) => `${headings[kind]}: ${inKind(kind).length}`).join(' | ')}`,
    );
    console.log(`Report: ${join(directory, 'report.md')}`);

    const partial = process.env['GAUNTLET_PARTIAL'] === '1';
    if (missing > 0 && !partial) {
      console.log(
        `\n${missing} of ${entries.length} cases did not run, so this is not a pass. ` +
          'Set GAUNTLET_PARTIAL=1 while you work on a few cases.',
      );
      return { status: 'failed' };
    }
    // Playwright passes a run whose only failures passed on retry. The report says they failed.
    if (inKind('failed').length > 0) return { status: 'failed' };
    return { status: result.status };
  }

  printsToStdio(): boolean {
    return true;
  }
}

const indent = (text: string): string[] => text.split('\n').map((line) => `  ${line}`);
