/**
 * Local dev utility: ingest a JUnit/report artifact into the local Testsaurus.
 *
 * Uses the same service path as POST /runs/ingest, but without the HTTP/API-key
 * layer, so it can run directly against the local database.
 * Refuses NODE_ENV=production and non-loopback DB_HOST values.
 *
 * Usage (from backend/):
 *   npx ts-node scripts/ingest-local-report.ts \
 *     --run-id 161 \
 *     --file /path/to/junit.xml \
 *     --new-execution \
 *     [--github-run-id 39223156419] \
 *     [--idempotency-key local-replay-1] \
 *     [--refs SORT-2441,SORT-2450,SORT-3140]
 */
import {
  assertLocalIngestEnvironment,
  loadLocalIngestEnvironment,
  parseLocalIngestArgs,
  readLocalReportFile,
} from './ingest-local-report-options';

async function main(): Promise<void> {
  const options = parseLocalIngestArgs(process.argv.slice(2));
  loadLocalIngestEnvironment(process.env);
  assertLocalIngestEnvironment(process.env);
  // Validate and load the artifact before bootstrapping Nest or mutating a run.
  const report = await readLocalReportFile(options.filePath);

  // Keep application imports after all non-mutating safety checks. This lets malformed
  // invocations fail without loading a module that can open a database connection.
  const { NestFactory } = await import('@nestjs/core');
  const { DataSource } = await import('typeorm');
  const { AppModule } = await import('../src/app.module');
  const { TestRunsService } = await import('../src/test-runs/test-runs.service');
  const { TestRunExecution } = await import('../src/test-runs/test-run-execution.entity');
  const { TestRunIngest } = await import('../src/test-runs/test-run-ingest.entity');
  const { TestRunItem } = await import('../src/test-runs/test-run-item.entity');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const service = app.get(TestRunsService);
    const dataSource = app.get(DataSource);

    if (options.newExecution) {
      await service.startNewExecution(options.runId);
    }

    const file = {
      fieldname: 'file',
      originalname: report.originalname,
      encoding: '7bit',
      mimetype: report.mimetype,
      buffer: report.buffer,
      size: report.buffer.length,
    } as Express.Multer.File;

    await service.ingestGithubJunitFile(
      { runId: options.runId, idempotencyKey: options.idempotencyKey, githubRunId: options.githubRunId },
      file,
    );

    const run = await service.findOne(options.runId);
    const executionId = run.currentExecutionId;
    if (!executionId) throw new Error('Run has no current execution after ingest');
    const execution = await dataSource
      .getRepository(TestRunExecution)
      .findOne({ where: { id: executionId } });
    const items = await dataSource
      .getRepository(TestRunItem)
      .find({ where: { testRunExecutionId: executionId } });

    const byStatus: Record<string, number> = {};
    for (const item of items) {
      byStatus[item.executionStatus] = (byStatus[item.executionStatus] ?? 0) + 1;
    }
    const refStatuses = options.refs.map((ref) => ({
      tcRefId: ref,
      statuses: items
        .filter((item) => item.tcRefId === ref || item.tcRefId?.startsWith(`${ref}#`))
        .map((item) => ({ tcRefId: item.tcRefId, status: item.executionStatus })),
    }));
    const ingest = await dataSource
      .getRepository(TestRunIngest)
      .findOne({ where: { idempotencyKey: options.idempotencyKey } });

    console.log(JSON.stringify({
      runId: options.runId,
      execution: execution
        ? { id: execution.id, index: execution.executionIndex, status: execution.status, githubRunId: execution.githubRunId }
        : null,
      itemCounts: byStatus,
      refStatuses,
      ingest: ingest
        ? { id: ingest.id, driftedRefs: ingest.driftedRefs, unmatchedTitles: ingest.unmatchedTitles }
        : null,
    }, null, 2));
  } finally {
    await app.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
