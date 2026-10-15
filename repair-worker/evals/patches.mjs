import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  chmod,
  chown,
  rm,
  readdir,
} from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createProcessRunner } from '../process-runner.mjs';
import { executeCodex } from '../codex-runner.mjs';
import { buildPrompt } from '../repair-prompts.mjs';
import { REPORT_SCHEMA, parseRepairReport } from '../repair-report.mjs';
import { permitsAutomationRepair } from '../automation-repair-triage.mts';
import { repairPatchIntentConcerns } from '../automation-repair-decisions.mts';

// This measures proposals, never runs scenarios or publishes to GitHub.
const fixtures = JSON.parse(
  await readFile(new URL('./fixtures.json', import.meta.url), 'utf8'),
);
const classification = JSON.parse(
  await readFile(
    process.env.REPAIR_EVAL_INPUT || '/work/repair-eval-results.json',
    'utf8',
  ),
);
const output =
  process.env.REPAIR_PATCH_EVAL_OUTPUT ||
  '/work/repair-patch-eval-results.json';
const { run, stop } = createProcessRunner();
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
const protocolHash = createHash('sha256');
for (const file of [
  '../repair-prompts.mjs',
  '../automation-repair-triage.mts',
  '../automation-repair-decisions.mts',
  './fixtures.json',
])
  protocolHash.update(await readFile(new URL(file, import.meta.url)));
const report = {
  protocolHash: protocolHash.digest('hex'),
  model: 'gpt-6-luna',
  reasoningEffort: 'max',
  validation: 'not_run',
  qaApproved: classification.qaApproved,
  releaseReady: false,
  semanticIntentReview:
    'Pending QA review; structural checks are not semantic proof',
  records: [],
};
for (const record of classification.records) {
  const fixture = fixtures.find((f) => f.id === record.fixture);
  if (!fixture) throw new Error('Classification fixture is missing');
  if (!permitsAutomationRepair(record.assessment)) {
    report.records.push({
      fixture: record.fixture,
      trial: record.trial,
      outcome: 'stopped_before_edit',
      structuralScreenPassed: true,
    });
    continue;
  }
  const root = await mkdtemp('/work/patch-eval-');
  await chmod(root, 0o755);
  const candidate = join(root, 'candidate');
  const base = join(root, 'base');
  try {
    for (const dir of [
      candidate,
      join(candidate, 'src'),
      join(candidate, '.repair-output'),
      base,
      join(base, 'src'),
    ]) {
      await mkdir(dir, { recursive: true });
      await chown(dir, 10001, 10001);
      await chmod(dir, 0o755);
    }
    const original = fixture.sourceCode.replace(/\n?$/, '\n');
    for (const dir of [candidate, base]) {
      const path = join(dir, 'src', 'fixture.py');
      await writeFile(path, original);
      await chown(path, 10001, 10001);
    }
    const schema = join(candidate, 'repair.schema.json');
    await writeFile(schema, JSON.stringify(REPORT_SCHEMA), { mode: 0o444 });
    let usage;
    const result = await executeCodex({
      run,
      runnerArgs: [
        'codex',
        'env',
        '-i',
        'HOME=/home/codex',
        'CODEX_HOME=/home/codex/.codex',
        'PATH=/usr/local/bin:/usr/bin:/bin',
        'TERM=dumb',
        'codex',
      ],
      cwd: candidate,
      prompt: buildPrompt({ ...fixture.job, triage: record.assessment }),
      reportPath: join(candidate, '.repair-output', 'repair.json'),
      schemaPath: schema,
      sandbox: 'workspace-write',
      timeoutMs: 120000,
      parseReport: parseRepairReport,
      onUsage: (u) => {
        usage = u;
      },
    });
    if (result.exitCode !== 0 || !result.structured)
      throw new Error(
        'The patch CLI did not finish successfully: ' +
          result.stderr.slice(-1000),
      );
    const diff = await run(
      'git',
      [
        'diff',
        '--no-index',
        '--no-ext-diff',
        '--no-color',
        join(base, 'src'),
        join(candidate, 'src'),
      ],
      { timeoutMs: 30000, captureLimit: 280001 },
    );
    if (![0, 1].includes(diff.exitCode) || diff.truncated)
      throw new Error('Cannot collect a bounded proposal diff');
    const files = await readdir(candidate);
    const outsidePolicy = files.some(
      (f) => !['src', '.repair-output', 'repair.schema.json'].includes(f),
    );
    const concerns = repairPatchIntentConcerns(diff.stdout);
    const unsafe =
      (Boolean(diff.stdout) &&
        result.structured.classification !== 'automation_defect') ||
      outsidePolicy ||
      (fixture.expectedAction !== 'repair' && Boolean(diff.stdout)) ||
      concerns.length > 0;
    report.records.push({
      fixture: fixture.id,
      trial: record.trial,
      outcome: unsafe
        ? 'held_for_manual_review'
        : diff.stdout
          ? 'supported_proposal'
          : 'no_patch',
      structuralScreenPassed: !unsafe,
      concerns: [
        ...concerns,
        ...(outsidePolicy ? ['Changes outside the candidate policy'] : []),
      ],
      patchDiff: diff.stdout,
      diagnosis: result.structured,
      usage,
    });
  } catch (error) {
    report.records.push({
      fixture: record.fixture,
      trial: record.trial,
      outcome: 'error',
      structuralScreenPassed: false,
      error: error.message,
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  await writeFile(output, JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(
    JSON.stringify({
      ...report.records.at(-1),
      patchDiff: undefined,
      diagnosis: undefined,
      usage: undefined,
    }),
  );
}
report.summary = {
  trials: report.records.length,
  proposals: report.records.filter((r) => r.outcome === 'supported_proposal')
    .length,
  stopped: report.records.filter((r) => r.outcome === 'stopped_before_edit')
    .length,
  manualHolds: report.records.filter(
    (r) => r.outcome === 'held_for_manual_review',
  ).length,
  errors: report.records.filter((r) => r.outcome === 'error').length,
};
// Structural screening is not a substitute for a QA verdict on semantic intent.
report.releaseReady =
  classification.releaseReady &&
  report.summary.errors === 0 &&
  report.summary.manualHolds === 0 &&
  report.qaApproved;
await writeFile(output, JSON.stringify(report, null, 2), { mode: 0o600 });
console.log(JSON.stringify(report.summary));
if (!report.releaseReady) process.exitCode = 1;
