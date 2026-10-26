/// <reference types="multer" />
import { TrackAttemptReportFailures1793000000000 } from '../src/database/migrations/1793000000000-TrackAttemptReportFailures';
/** Local-only integration fixture. Creates/drops a separate schema; never changes public rows. */
import 'reflect-metadata';
import * as JSZip from 'jszip';
import { TestRunsService } from '../src/test-runs/test-runs.service';
import { createHash } from 'crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'fs';
import { join, resolve } from 'path';
import { tmpdir } from 'os';
import { execFileSync } from 'child_process';
import { randomUUID } from 'crypto';
import { parse } from 'dotenv';
import { strict as assert } from 'assert';
import { DataSource } from 'typeorm';
import { createDatabaseOptions } from '../src/database/database.config';
import { AddBuildAttempts1791800000000 } from '../src/database/migrations/1791800000000-AddBuildAttempts';
import { TestRunAttemptsService } from '../src/test-runs/test-run-attempts.service';
import { TestRunItem } from '../src/test-runs/test-run-item.entity';
import { TestRunAttempt } from '../src/test-runs/test-run-attempt.entity';

async function main() {
  const env = parse(readFileSync('.env'));
  if (!['localhost', '127.0.0.1', '::1'].includes(env.DB_HOST ?? 'localhost')) throw new Error('Local DB required');
  const schema = `rerun_fixture_${Date.now()}`;
  const options = createDatabaseOptions({ host: env.DB_HOST, port: Number(env.DB_PORT), username: env.DB_USERNAME, password: env.DB_PASSWORD, database: env.DB_NAME });
  if (options.type !== 'postgres') throw new Error('PostgreSQL required');
  const db = new DataSource({ ...options, schema, migrationsRun: false });
  await db.initialize();
  const q = db.createQueryRunner();
  await q.connect();
  try {
    await q.query(`CREATE SCHEMA "${schema}"`);
    await q.query(`SET search_path TO "${schema}", public`);
    const existingTables: Array<{ tablename: string }> = await q.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
    for (const { tablename } of existingTables.filter((table) => table.tablename !== 'test_run_attempts')) {
      if (!/^[a-zA-Z0-9_]+$/.test(tablename)) throw new Error('Unexpected table identifier');
      await q.query(`CREATE TABLE "${schema}"."${tablename}" (LIKE public."${tablename}" INCLUDING ALL)`);
    }
    const defaults: Array<{ table_name: string; column_name: string }> = await q.query(
      "SELECT table_name,column_name FROM information_schema.columns WHERE table_schema=$1 AND column_default LIKE 'nextval(%'", [schema]);
    for (let i = 0; i < defaults.length; i++) {
      const { table_name, column_name } = defaults[i];
      await q.query(`CREATE SEQUENCE "${schema}".fixture_seq_${i}`);
      await q.query(`ALTER TABLE "${schema}"."${table_name}" ALTER COLUMN "${column_name}" SET DEFAULT nextval('"${schema}".fixture_seq_${i}'::regclass)`);
    }
    await q.query('ALTER TABLE test_run_items DROP COLUMN IF EXISTS "effectiveAttemptId"');
    await q.query('ALTER TABLE test_run_artifacts DROP COLUMN IF EXISTS "executionAttemptId"');
    await q.query('ALTER TABLE test_run_ingests DROP COLUMN IF EXISTS "executionAttemptId"');
    await new AddBuildAttempts1791800000000().up(q);
    await new TrackAttemptReportFailures1793000000000().up(q);
    await q.query(`INSERT INTO test_runs(id,name,"projectId","currentExecutionId",status) VALUES(1,'Isolated fixture',1,5,'failed')`);
    await q.query(`INSERT INTO test_run_executions(id,"testRunId","executionIndex",status) VALUES(5,1,5,'failed')`);
    for (let i = 0; i < 50; i++) await q.query(`INSERT INTO test_run_items(id,"testRunId","testRunExecutionId","testCaseId","tcRefId","executionStatus") VALUES($1,1,5,$1,$2,$3)`, [i + 1, `FIX-${i}`, i < 30 ? 'passed' : 'failed']);
    const attempts = new TestRunAttemptsService(db);
    const refs = Array.from({ length: 20 }, (_, i) => `FIX-${i + 30}`);
    const attempt = await attempts.reserve(1, 5, 'rerun', 'fixture', refs, 'fixture-sha');
    await attempts.markDispatch(attempt.id, 'pending');
    await assert.rejects(() => attempts.reserve(1, 5, 'rerun', 'fixture', refs, 'fixture-sha'), /already active/);
    const apply = (item: TestRunItem, result: { tcRefId?: string; status: TestRunItem['executionStatus'] }) => { item.executionStatus = result.status; };
    const summarize = (items: TestRunItem[]) => ({ byExecutionStatus: items.reduce((counts, item) => ({ ...counts, [item.executionStatus]: (counts[item.executionStatus] ?? 0) + 1 }), {} as Record<string, number>) });
    const results = refs.map((tcRefId) => ({ tcRefId, status: 'passed' as const }));
    await attempts.complete(attempt.id, 1, 5, 'digest1', results, { commitSha: 'fixture-sha' }, apply, summarize);
    let items = await db.getRepository(TestRunItem).find({ where: { testRunExecutionId: 5 }, order: { id: 'ASC' } });
    assert.equal(items.filter((item) => item.executionStatus === 'passed').length, 50);
    assert(items.slice(0, 30).every((item) => item.effectiveAttemptId !== attempt.id));
    const history = await attempts.list(1, 5);
    assert.equal(history.length, 2);
    assert.equal(history[0].results.filter((result) => result.executionStatus === 'failed').length, 20);
    await attempts.complete(attempt.id, 1, 5, 'digest1', results, { commitSha: 'fixture-sha' }, apply, summarize);
    await assert.rejects(() => attempts.complete(attempt.id, 1, 5, 'changed', results, {}, apply, summarize), /different report/);
    await db.getRepository(TestRunItem).update({ id: 50 }, { executionStatus: 'failed' });
    const second = await attempts.reserve(1, 5, 'rerun', 'fixture', ['FIX-49'], 'fixture-sha');
    await attempts.complete(second.id, 1, 5, 'digest2', [{ tcRefId: 'FIX-0', status: 'failed' }], { commitSha: 'fixture-sha' }, apply, summarize);
    items = await db.getRepository(TestRunItem).findBy({ testRunExecutionId: 5 });
    assert.equal(items.find((item) => item.tcRefId === 'FIX-0')!.executionStatus, 'passed');
    assert.equal(items.find((item) => item.tcRefId === 'FIX-49')!.executionStatus, 'failed');
    assert.equal((await db.getRepository(TestRunAttempt).findOneByOrFail({ id: second.id })).status, 'incomplete');
    const interrupted = await attempts.reserve(1, 5, 'rerun', 'fixture', ['FIX-49'], 'fixture-sha');
    await attempts.interrupt(1, 5, interrupted.id);
    await attempts.interrupt(1, 5, interrupted.id);
    assert.equal((await attempts.get(1, 5, interrupted.id)).status, 'incomplete');
    const third = await attempts.reserve(1, 5, 'rerun', 'fixture', ['FIX-49'], 'fixture-sha');
    await assert.rejects(() => attempts.complete(interrupted.id, 1, 5, 'old', [{ tcRefId: 'FIX-49', status: 'passed' }], { commitSha: 'fixture-sha' }, apply, summarize), /newer attempt/);
    const stored = new Map<string, Buffer>();
    const storage = { getPresignedUrl: async (key: string) => `http://fixture-storage.invalid/${encodeURIComponent(key)}`, upload: async (buffer: Buffer, key: string) => { stored.set(key, buffer); }, getObjectBuffer: async (key: string) => ({ buffer: stored.get(key)! }) };
    const tables = ['test_runs', 'test_run_items', 'test_run_artifacts', 'test_run_snapshots', 'test_run_ingests', 'test_run_executions', 'test_run_automation_configs', 'test_run_configured_test_cases', 'test_cases', 'test_suites', 'test_suite_workflows', 'projects'];
    const repositories = tables.map((table) => db.getRepository(db.entityMetadatas.find((metadata) => metadata.tableName === table)!.target));
    const service = new TestRunsService(...[...repositories, storage, {}, db, undefined, undefined, undefined, undefined, undefined, attempts] as unknown as ConstructorParameters<typeof TestRunsService>);
    const zip = new JSZip();
    zip.file('junit.xml', '<testsuite><testcase tcRefId="FIX-49" name="recovered" /></testsuite>');
    zip.file('fixture-result.json', JSON.stringify({ uuid: 'fixture', name: 'recovered', status: 'passed', labels: [{ name: 'testsaurus.ref', value: 'FIX-49' }], attachments: [{ name: 'rerun evidence', source: 'evidence.txt', type: 'text/plain' }] }));
    zip.file('evidence.txt', 'retained evidence');
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    const file = { buffer, originalname: 'reports.zip', mimetype: 'application/zip' } as Express.Multer.File;
    const dto = { runId: 1, executionId: 5, executionAttemptId: third.id, commitSha: 'fixture-sha', sourceDigest: createHash('sha256').update(buffer).digest('hex') };
    const ingested = await service.ingestGithubJunitFile(dto, file);
    assert.equal(ingested.items.filter((item) => item.executionStatus === 'passed').length, 50);
    assert.equal(ingested.items.find((item) => item.tcRefId === 'FIX-49')!.artifacts.length, 1);
    assert.deepEqual(await service.attemptRawReport(1, 5, third.id), buffer);
    await service.ingestGithubJunitFile(dto, file);
    assert.equal((await service.findOne(1)).items.find((item) => item.tcRefId === 'FIX-49')!.artifacts.length, 1);
    // A fresh protocol baseline: the complete service + real report generation path.
    await q.query(`INSERT INTO test_run_executions(id,"testRunId","executionIndex",status) VALUES(6,1,6,'pending')`);
    await q.query(`UPDATE test_runs SET "currentExecutionId"=6 WHERE id=1`);
    const allRefs = Array.from({ length: 50 }, (_, i) => `E2E-1#${i}`);
    for (let i = 0; i < 50; i++) await q.query(`INSERT INTO test_run_items(id,"testRunId","testRunExecutionId","testCaseId","tcRefId","executionStatus") VALUES($1,1,6,$1,$2,'not_executed')`, [101 + i, allRefs[i]]);
    async function rawBundle(refs: string[], failures: Set<string>, start: number) {
      const archive = new JSZip();
      let xml = '<testsuite>';
      for (const ref of refs) {
        const failed = failures.has(ref);
        xml += `<testcase tcRefId="${ref}" name="same title">${failed ? '<failure message="fixture failure" />' : ''}</testcase>`;
        archive.file(`${randomUUID()}-result.json`, JSON.stringify({ uuid: randomUUID(), name: 'same title', status: failed ? 'failed' : 'passed', start, stop: start + 1,
          labels: [{ name: 'testsaurus.ref', value: ref }], attachments: [{ name: 'original evidence', source: 'shared.txt', type: 'text/plain' }] }));
      }
      archive.file('shared.txt', `Evidence from ${start}`);
      archive.file('junit.xml', xml + '</testsuite>');
      return archive.generateAsync({ type: 'nodebuffer' });
    }
    async function upload(attemptId: string, bytes: Buffer) {
      return service.ingestGithubJunitFile({ runId: 1, executionId: 6, executionAttemptId: attemptId, commitSha: 'fixture-sha' },
        { buffer: bytes, originalname: 'reports.zip', mimetype: 'application/zip' } as Express.Multer.File);
    }
    const initial = await attempts.reserve(1, 6, 'initial', 'fixture', allRefs, 'fixture-sha');
    const initialBytes = await rawBundle(allRefs, new Set(allRefs.slice(30)), 1000);
    const initialRun = await upload(initial.id, initialBytes);
    assert.equal(initialRun.currentExecution!.status, 'failed');
    assert.equal(initialRun.items.filter((item) => item.executionStatus === 'passed').length, 30);
    const retry = await attempts.reserve(1, 6, 'rerun', 'fixture', allRefs.slice(30), 'fixture-sha');
    const retryBytes = await rawBundle(allRefs.slice(30), new Set(), 2000);
    const recovered = await upload(retry.id, retryBytes);
    assert.equal(recovered.currentExecution!.status, 'completed');
    assert.equal(recovered.items.filter((item) => item.executionStatus === 'passed').length, 50);
    assert.equal(recovered.items.find((item) => item.tcRefId === allRefs[49])!.artifacts.length, 1);
    const oldEvidence = await service.attemptEvidenceLinks(1, 6, initial.id);
    assert.equal(oldEvidence.length, 50);
    const inputs = await service.attemptReportInputs(1, 6, retry.id);
    assert(inputs.attempts.every((entry) => entry.rawAvailable));
    const directory = mkdtempSync(join(tmpdir(), 'testsaurus-failed-rerun-'));
    writeFileSync(join(directory, 'inputs.json'), JSON.stringify(inputs));
    writeFileSync(join(directory, 'initial.zip'), initialBytes);
    writeFileSync(join(directory, 'retry.zip'), retryBytes);
    const runner = resolve(process.cwd(), '../../qa-qax-runner-scripts');
    execFileSync(process.env.RERUN_PYTHON ?? 'python3', ['-c',
      'import sys,json; from pathlib import Path; sys.path.insert(0,sys.argv[1]); from compose_attempt_reports import compose; p=Path(sys.argv[2]); compose(json.loads((p/"inputs.json").read_text()),[(p/"initial.zip").read_bytes(),(p/"retry.zip").read_bytes()],p/"output")', runner, directory]);
    execFileSync('allure', ['generate', join(directory, 'output/allure_results'), '--single-file', '-o', join(directory, 'allure'), '--clean']);
    const reports = new JSZip();
    reports.file('composition.json', readFileSync(join(directory, 'output/composition.json')));
    reports.file('junit.xml', readFileSync(join(directory, 'output/junit.xml')));
    reports.file('index.html', readFileSync(join(directory, 'allure/index.html')));
    await service.finishAttempt(1, 6, retry.id);
    assert((await attempts.get(1, 6, retry.id)).reportError);
    assert.deepEqual(await service.publishAttemptReports(1, 6, retry.id, { buffer: await reports.generateAsync({ type: 'nodebuffer' }) } as Express.Multer.File), { published: true });
    assert.equal((await attempts.get(1, 6, retry.id)).reportError, null);
    assert((await service.attemptReportLinks(1, 6, retry.id))!.allure.includes('fixture-storage.invalid'));
    console.log(`PASS: fresh initial 30/20 -> retry 20 -> cumulative 50/0, original evidence, real Allure, validated report publication. Report: ${join(directory, 'allure/index.html')}`);
    writeFileSync(join(tmpdir(), 'testsaurus-failed-rerun-latest.json'), JSON.stringify({ report: join(directory, 'allure/index.html') }));

  } finally {
    await q.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await q.release();
    await db.destroy();
  }
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
