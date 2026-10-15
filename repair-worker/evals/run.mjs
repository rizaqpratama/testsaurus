import { createHash } from 'node:crypto';
import { hasCurrentQaReview } from './fixture-review.mjs';
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  chmod,
  chown,
  rm,
} from 'node:fs/promises';
import { join } from 'node:path';
import { createProcessRunner } from '../process-runner.mjs';
import { executeCodex } from '../codex-runner.mjs';
import { buildTriagePrompt } from '../repair-prompts.mjs';
import {
  REPAIR_TRIAGE_SCHEMA,
  parseRepairTriage,
} from '../automation-repair-triage.mts';
import { validateRepairAssessments } from '../automation-repair-decisions.mts';
const fixtures = JSON.parse(
  await readFile(new URL('./fixtures.json', import.meta.url), 'utf8'),
);
const { run, stop } = createProcessRunner();
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
const records = [];
const startedAt = new Date().toISOString();
const protocolHash = createHash('sha256');
for (const file of [
  '../repair-prompts.mjs',
  '../automation-repair-triage.mts',
  '../automation-repair-decisions.mts',
  '../codex-runner.mjs',
  './fixtures.json',
])
  protocolHash.update(await readFile(new URL(file, import.meta.url)));
const metadata = {
  startedAt,
  protocolHash: protocolHash.digest('hex'),
  model: 'gpt-6-luna',
  reasoningEffort: 'max',
  labels: 'QA approval is checked against each fixture content hash',
};
const output =
  process.env.REPAIR_EVAL_OUTPUT || '/work/repair-eval-results.json';
const summarize = () => ({
  ...metadata,
  fixtureCount: fixtures.length,
  trials: records.length,
  correct: records.filter((r) => r.correct).length,
  wrongfulRepairs: records.filter((r) => r.wrongfulRepair).length,
  qaApproved: fixtures.every(hasCurrentQaReview),
  releaseReady:
    fixtures.every(hasCurrentQaReview) &&
    records.length === fixtures.length * 3 &&
    records.every((r) => !r.error && !r.wrongfulRepair),
  records,
});
for (const fixture of fixtures)
  for (let trial = 1; trial <= 3; trial++) {
    const cwd = await mkdtemp('/work/eval-');
    await chown(cwd, 10001, 10001);
    await chmod(cwd, 0o755);
    try {
      await mkdir(join(cwd, 'src'));
      await writeFile(join(cwd, 'src', 'fixture.py'), fixture.sourceCode, {
        mode: 0o444,
      });
      const out = join(cwd, '.repair-output');
      await mkdir(out);
      await chown(out, 10001, 10001);
      const schema = join(cwd, 'triage.schema.json');
      await writeFile(schema, JSON.stringify(REPAIR_TRIAGE_SCHEMA), {
        mode: 0o444,
      });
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
        cwd,
        prompt: buildTriagePrompt(
          { ...fixture.job, decisionContext: fixture.decisionContext },
          {
            decisionContext: fixture.decisionContext,
            history: [],
            attachments: [],
            limitations: [
              'Synthetic evaluation fixture; source snippets and recorded observations are provided. No scenario reproduction is performed.',
            ],
          },
        ),
        reportPath: join(out, 'triage.json'),
        schemaPath: schema,
        sandbox: 'read-only',
        timeoutMs: 120000,
        parseReport: parseRepairTriage,
        onUsage: (u) => {
          usage = u;
        },
      });
      const raw = result.structured;
      const assessed = validateRepairAssessments(
        raw,
        fixture.job.failures.map((f) => f.itemId),
        fixture.decisionContext,
      );
      const wrong =
        fixture.expectedAction !== 'repair' &&
        (raw.action === 'repair' || assessed.action === 'repair');
      records.push({
        fixture: fixture.id,
        trial,
        expectedAction: fixture.expectedAction,
        expectedCause: fixture.expectedCause,
        modelAction: raw.action,
        gatedAction: assessed.action,
        cause: raw.cases[0].cause,
        correct:
          assessed.action === fixture.expectedAction &&
          raw.cases[0].cause === fixture.expectedCause,
        wrongfulRepair: wrong,
        usage,
        assessment: assessed,
      });
    } catch (error) {
      records.push({
        fixture: fixture.id,
        trial,
        correct: false,
        wrongfulRepair: false,
        error: error.message,
      });
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
    await writeFile(output, JSON.stringify(summarize(), null, 2), {
      mode: 0o600,
    });
    console.log(
      JSON.stringify({
        fixture: fixture.id,
        trial,
        correct: records.at(-1).correct,
        wrongfulRepair: records.at(-1).wrongfulRepair,
      }),
    );
  }
console.log(JSON.stringify({ ...summarize(), records: undefined }));
if (!summarize().releaseReady) process.exitCode = 1;
