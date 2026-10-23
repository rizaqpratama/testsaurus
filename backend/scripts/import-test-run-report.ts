/**
 * Operator-only report backfill. Does not ingest or modify execution results.
 * Run from backend/ with npx ts-node scripts/import-test-run-report.ts
 * (use typechecking so TypeORM can infer imported domain type metadata).
 * --project 1 --run 142 --build 4 --github-run 39196888994 --file /path/source.zip
 * Use --generated-html when the source is an Allure 2 single-file HTML report.
 */
import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { DatabaseModule } from '../src/database/database.module';
import { StorageModule } from '../src/storage/storage.module';
import { TestRunReportsService } from '../src/test-run-reports/test-run-reports.service';
import { importGeneratedAllure } from '../src/test-run-reports/import-generated-allure';

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), DatabaseModule, StorageModule], providers: [TestRunReportsService] })
class ReportImportApplication {}

async function main() {
  const { values } = parseArgs({ options: {
    project: { type: 'string' }, run: { type: 'string' }, build: { type: 'string' },
    'github-run': { type: 'string' }, file: { type: 'string' }, 'generated-html': { type: 'boolean', default: false },
  } });
  const integer = (key: 'project' | 'run' | 'build') => {
    const raw = values[key];
    if (!raw || !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error(`--${key} must be a positive integer`);
    return Number(raw);
  };
  const projectId = integer('project');
  const runId = integer('run');
  const build = integer('build');
  if (!values.file || !values['github-run'] || !/^\d+$/.test(values['github-run'])) {
    throw new Error('--file and --github-run are required to verify the historical source association');
  }
  const bytes = await readFile(values.file);
  const buffer = values['generated-html'] ? await importGeneratedAllure(bytes.toString('utf8')) : bytes;
  const app = await NestFactory.createApplicationContext(ReportImportApplication, { logger: ['error', 'warn'] });
  try {
    const dataSource = app.get(DataSource);
    const reports = app.get(TestRunReportsService);
    const verify = async (query: { query(sql: string, args: unknown[]): Promise<any> }, lock = false) => {
      const rows = await query.query(`SELECT e.id, e."reportAttemptId"::text AS "attemptId", e."githubRunId"
        FROM test_run_executions e JOIN test_runs r ON r.id = e."testRunId"
        WHERE r.id = $1 AND r."projectId" = $2 AND e."executionIndex" = $3 AND r."executionMode" = 'automated'
        ${lock ? 'FOR UPDATE OF r, e' : ''}`, [runId, projectId, build]);
      if (!rows[0] || rows[0].githubRunId !== values['github-run']) {
        throw new Error('Source GitHub identity does not match the requested project/run/build');
      }
      return rows[0] as { id: number; attemptId: string };
    };
    await verify(dataSource);
    const source = await reports.stageSource(buffer);
    if (!source.hasAllure) throw new Error('This source has no Allure scenario evidence');
    await dataSource.transaction(async (manager) => {
      const execution = await verify(manager, true);
      await reports.acceptSource(execution.id, execution.attemptId, source, manager);
    });
    process.stdout.write(`Report source queued for project ${projectId}, run ${runId}, build ${build}.\n`);
    if (values['generated-html']) process.stdout.write('Imported transformed report evidence; original UUIDs/fixture relationships and parameter modes may be unavailable.\n');
  } finally {
    await app.close();
  }
}
void main().catch((error) => { process.stderr.write((error instanceof Error ? error.message : 'Report import failed') + '\n'); process.exitCode = 1; });
