import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { FullResult, TestCase, TestResult } from '@playwright/test/reporter';
import GauntletReporter, { type GauntletReport } from './reporter.ts';

const attempt = (status: TestResult['status'], retry: number, message?: string) =>
  ({ status, retry, annotations: [], error: message && { message } }) as unknown as TestResult;

// `--retries` and `--repeat-each` run a case more than once. One failure is the finding.
test('a passing retry does not hide a failed attempt', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'gauntlet-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  t.mock.method(console, 'log', () => undefined);
  process.env['GAUNTLET_REPORT_DIR'] = directory;
  // Without this, the 115 cases this test never runs would fail the run on their own.
  process.env['GAUNTLET_PARTIAL'] = '1';
  t.after(() => delete process.env['GAUNTLET_PARTIAL']);

  const reporter = new GauntletReporter();
  const race = { title: '[REG-11] signup race', annotations: [] } as unknown as TestCase;
  reporter.onTestEnd(race, attempt('failed', 0, 'two accounts for one email'));
  reporter.onTestEnd(race, attempt('passed', 1));
  // Playwright calls the case flaky and the run passed.
  const { status } = await reporter.onEnd({ status: 'passed' } as FullResult);

  const report: GauntletReport = JSON.parse(readFileSync(join(directory, 'report.json'), 'utf8'));
  assert.deepEqual(report['REG-11'], { kind: 'failed', message: 'two accounts for one email' });
  assert.equal(status, 'failed');
});
