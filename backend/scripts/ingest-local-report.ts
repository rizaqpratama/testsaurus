/**
 * Local dev utility: ingest a JUnit/report artifact into the local Testsaurus.
 *
 * Uses the same service path as POST /runs/ingest, but without the HTTP/API-key
 * layer, so it can run directly against the local database.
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
import { NestFactory } from '@nestjs/core';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { TestRunsService } from '../src/test-runs/test-runs.service';
import { TestRunExecution } from '../src/test-runs/test-run-execution.entity';
import { TestRunIngest } from '../src/test-runs/test-run-ingest.entity';
import { TestRunItem } from '../src/test-runs/test-run-item.entity';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return undefined;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : undefined;
}

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main(): Promise<void> {
  const runId = Number(arg('run-id') ?? 161);
  const filePath = arg('file');
  if (!Number.isInteger(runId) || runId < 1) {
    throw new Error('--run-id must be a positive integer');
  }
  if (!filePath) {
    throw new Error('--file is required (JUnit XML or reports zip)');
  }
  const idempotencyKey = arg('idempotency-key') ?? `local-ingest-${Date.now()}`;
  const githubRunId = arg('github-run-id');
  const refs = (arg('refs') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const service = app.get(TestRunsService);
    const dataSource = app.get(DataSource);

    if (flag('new-execution')) {
      await service.startNewExecution(runId);
    }

    const buffer = readFileSync(resolve(filePath));
    const file = {
      fieldname: 'file',
      originalname: basename(filePath),
      encoding: '7bit',
      mimetype: filePath.endsWith('.zip') ? 'application/zip' : 'application/xml',
      buffer,
      size: buffer.length,
    } as Express.Multer.File;

    await service.ingestGithubJunitFile(
      { runId, idempotencyKey, githubRunId },
      file,
    );

    const run = await service.findOne(runId);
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
    const refStatuses = refs.map((ref) => ({
      tcRefId: ref,
      statuses: items
        .filter((item) => item.tcRefId === ref || item.tcRefId?.startsWith(`${ref}#`))
        .map((item) => ({ tcRefId: item.tcRefId, status: item.executionStatus })),
    }));
    const ingest = await dataSource
      .getRepository(TestRunIngest)
      .findOne({ where: { idempotencyKey } });

    console.log(JSON.stringify({
      runId,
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

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
