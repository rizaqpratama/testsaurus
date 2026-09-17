#!/usr/bin/env node
/**
 * Close stuck in-flight executions on an automated test run (local manual testing helper).
 *
 * Marks pending/running/ingesting executions as failed and mirrors status onto the run
 * when the run's current execution was in that set.
 *
 * Usage:
 *   node backend/scripts/cleanup-stuck-executions.mjs --run-id 3
 *
 * Optional:
 *   --dry-run   Print what would change without writing
 */

import pg from 'pg';

function parseArgs(argv) {
  const args = { dryRun: false };
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--run-id') args.runId = Number(argv[++i]);
    else if (arg === '--dry-run') args.dryRun = true;
    else throw new Error(`Unknown arg: ${arg}`);
  }
  if (!args.runId) throw new Error('Required: --run-id');
  return args;
}

const IN_FLIGHT = ['pending', 'running', 'ingesting'];

async function main() {
  const args = parseArgs(process.argv);
  const client = new pg.Client({
    host: process.env.PGHOST ?? 'localhost',
    port: Number(process.env.PGPORT ?? 5433),
    user: process.env.PGUSER ?? 'testsaurus_dev',
    password: process.env.PGPASSWORD ?? 'testsaurus_dev',
    database: process.env.PGDATABASE ?? 'testsaurus',
  });
  await client.connect();

  try {
    const runRes = await client.query(
      'SELECT id, name, status, "currentExecutionId" FROM test_runs WHERE id = $1',
      [args.runId],
    );
    if (!runRes.rows.length) throw new Error(`Test run #${args.runId} not found`);
    const run = runRes.rows[0];

    const stuckRes = await client.query(
      `SELECT id, "executionIndex", status, trigger, "githubRunId"
       FROM test_run_executions
       WHERE "testRunId" = $1 AND status = ANY($2::text[])
       ORDER BY "executionIndex"`,
      [args.runId, IN_FLIGHT],
    );

    if (!stuckRes.rows.length) {
      console.log(`Run #${args.runId} (${run.name}): no in-flight executions. Run status=${run.status}.`);
      return;
    }

    console.log(`Run #${args.runId} (${run.name}) — closing ${stuckRes.rows.length} in-flight execution(s):`);
    for (const row of stuckRes.rows) {
      console.log(
        `  Execution #${row.executionIndex} (id=${row.id}, status=${row.status}, trigger=${row.trigger}, githubRunId=${row.githubRunId ?? 'null'})`,
      );
    }

    if (args.dryRun) {
      console.log('Dry run — no changes written.');
      return;
    }

    await client.query('BEGIN');
    const closed = await client.query(
      `UPDATE test_run_executions
       SET status = 'failed', "finishedAt" = NOW()
       WHERE "testRunId" = $1 AND status = ANY($2::text[])
       RETURNING id, "executionIndex", status, "finishedAt"`,
      [args.runId, IN_FLIGHT],
    );

    const currentWasStuck = stuckRes.rows.some((row) => row.id === run.currentExecutionId);
    if (currentWasStuck) {
      await client.query(
        `UPDATE test_runs
         SET status = 'failed', "finishedAt" = NOW()
         WHERE id = $1`,
        [args.runId],
      );
    }

    await client.query('COMMIT');

    const afterRun = await client.query(
      'SELECT id, status, "currentExecutionId", "finishedAt" FROM test_runs WHERE id = $1',
      [args.runId],
    );
    const afterExecs = await client.query(
      `SELECT id, "executionIndex", status, trigger, "finishedAt"
       FROM test_run_executions WHERE "testRunId" = $1 ORDER BY "executionIndex"`,
      [args.runId],
    );

    console.log('Done.');
    console.log('Run:', afterRun.rows[0]);
    console.log('Executions:', afterExecs.rows);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
