import { AutomationRepairReview } from './automation-repair-review.entity';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { AutomationRepairsService } from './automation-repairs.service';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import type { AutomationRepairTriage } from '@testsaurus/shared';

// Requires an initialized Testsaurus database; fixtures remain in pg_temp and are rolled back.
const databaseUrl = process.env.REPAIR_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;
const triage: AutomationRepairTriage = { protocolVersion: 2, cases: [{ itemId: 901, expectedBehavior: 'The service responds', observedBehavior: 'Connection reset', expectationCitations: [{ sourceId: 'case:901', quote: 'The service responds' }], whyAutomationIsWrong: '', intentImpact: 'unknown', cause: 'environment', repeatability: 'suspected_intermittent', action: 'retry', baselineState: 'unknown', confidence: 'medium', evidence: ['Connection reset'], limitations: [] }], cause: 'environment', repeatability: 'suspected_intermittent', action: 'retry', confidence: 'medium',
  reasoning: 'The recorded failure suggests a transient connection reset. A controlled retry could distinguish it from a persistent failure.', evidence: ['TC-1: connection reset'], limitations: ['No scenario was rerun'] };

describePostgres('triage persistence and fencing (PostgreSQL)', () => {
  let source: DataSource;
  let runner: QueryRunner;
  let service: AutomationRepairsService;
  beforeAll(async () => {
    source = new DataSource({ type: 'postgres', url: databaseUrl, entities: [AutomationRepairJob, AutomationRepairAttempt, AutomationRepairJobEvent, AutomationRepairReview], synchronize: false });
    await source.initialize();
  });
  beforeEach(async () => {
    runner = source.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    await runner.query('SET LOCAL search_path = pg_temp');
    for (const table of ['automation_repair_jobs', 'automation_repair_attempts', 'automation_repair_job_events', 'automation_repair_reviews']) {
      await runner.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP`);
      await runner.query(`CREATE TEMP SEQUENCE ${table}_test_ids`);
      await runner.query(`ALTER TABLE ${table} ALTER COLUMN id SET DEFAULT nextval('${table}_test_ids')`);
    }
    await runner.query(`INSERT INTO automation_repair_jobs (id, "projectId", "testRunId", "executionId", "createdByUserId", "dedupeKey", "repositoryOwner", "repositoryName", "sourceCommit", failures, status, phase, "attemptCount", "leaseToken", "leaseExpiresAt")
      VALUES (-700, 1, 116, 155, 1, 'triage-fixture', 'qa', 'tests', $1, '[]', 'running', 'triaging', 1, 'lease', NOW() + INTERVAL '1 minute')`, ['a'.repeat(40)]);
    await runner.query(`UPDATE automation_repair_jobs SET failures=$1, "decisionContext"=$2 WHERE id=-700`, [JSON.stringify([{ itemId: 901 }]), JSON.stringify({ protocolVersion: 2, context: null, sources: [{ id: 'case:901', kind: 'case', itemIds: [901], content: 'The service responds', contentHash: 'fixture', recordedAt: '2026-10-14' }], comparisons: [], limitations: [] })]);
    await runner.query(`INSERT INTO automation_repair_attempts ("jobId", "attemptNumber", status, phase, "startedAt") VALUES (-700, 1, 'running', 'triaging', NOW())`);
    service = new AutomationRepairsService({ getRepository: (entity) => runner.manager.getRepository(entity), transaction: (callback) => runner.manager.transaction(callback) } as never,
      {} as never, { findOne: vi.fn().mockResolvedValue({ repairAgentEnabled: true }) } as never, {} as never, {} as never,
      runner.manager.getRepository(AutomationRepairJob), runner.manager.getRepository(AutomationRepairJobEvent), { get: vi.fn().mockResolvedValue({ autoPublishDraft: false }) } as never,
      { assertJob: vi.fn() } as never, runner.manager.getRepository(AutomationRepairAttempt), { check: async () => [], build: async () => ({}) } as never);
  });
  afterEach(async () => {
    if (runner?.isTransactionActive) await runner.rollbackTransaction();
    await runner?.release();
  });
  afterAll(async () => { if (source?.isInitialized) await source.destroy(); });

  it('persists retry reasoning as terminal triage with no patch or publishing state', async () => {
    expect(await service.submitTriage(-700, { leaseToken: 'lease', triage, sessionId: 'triage-session' })).toMatchObject({ decision: 'stop' });
    const job = await runner.manager.getRepository(AutomationRepairJob).findOneByOrFail({ id: -700 });
    const attempt = await runner.manager.getRepository(AutomationRepairAttempt).findOneByOrFail({ jobId: -700 });
    expect(job).toMatchObject({ status: 'triaged', leaseToken: null, patchDiff: null, publicationStatus: 'off', triage: { action: 'retry', sessionId: 'triage-session' } });
    expect(attempt).toMatchObject({ status: 'triaged', result: { validation: 'not_run', changedPaths: [], triage: { action: 'retry' } } });
    expect(await runner.manager.getRepository(AutomationRepairJobEvent).count()).toBe(1);
    await expect(service.submitTriage(-700, { leaseToken: 'lease', triage })).rejects.toThrow(/no longer owns/);
  });
  it('allows a separate repair completion after persisted automation triage', async () => {
    const accepted = { ...triage, cases: [{ ...triage.cases![0], cause: 'automation_defect' as const, action: 'repair' as const, baselineState: 'defect_present' as const, confidence: 'high' as const, repeatability: 'unknown' as const, intentImpact: 'preserves' as const, whyAutomationIsWrong: 'The helper is wrong while the expectation remains intact' }], baselineState: 'defect_present' as const, cause: 'automation_defect' as const, repeatability: 'unknown' as const, action: 'repair' as const, confidence: 'high' as const };
    expect(await service.submitTriage(-700, { leaseToken: 'lease', triage: accepted, sessionId: 'triage-session' })).toMatchObject({ decision: 'repair' });
    await service.heartbeat(-700, { leaseToken: 'lease', phase: 'proposing_patch' });
    const diff = 'diff --git a/tests/step.py b/tests/step.py\n--- a/tests/step.py\n+++ b/tests/step.py\n@@ -1 +1 @@\n-old\n+new\n';
    const completed = await service.complete(-700, { leaseToken: 'lease', status: 'patch_ready', diagnosis: 'Automation patch prepared', patchDiff: diff, proposedClassification: 'automation_defect', sessionId: 'patch-session' });
    expect(completed).toMatchObject({ status: 'patch_ready', publicationStatus: 'off', triage: { sessionId: 'triage-session' } });
    expect(completed.attempts[0]).toMatchObject({ status: 'patch_ready', sessionId: 'patch-session', result: { triage: { sessionId: 'triage-session' }, validation: 'not_run' } });
  });
  it('rolls back the job decision if its attempt history cannot be saved', async () => {
    await runner.query(`CREATE FUNCTION pg_temp.reject_attempt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'attempt write failed'; END $$`);
    await runner.query(`CREATE TRIGGER reject_attempt BEFORE UPDATE ON automation_repair_attempts FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_attempt()`);
    await expect(service.submitTriage(-700, { leaseToken: 'lease', triage })).rejects.toThrow(/attempt write failed/);
    expect(await runner.manager.getRepository(AutomationRepairJob).findOneByOrFail({ id: -700 })).toMatchObject({ status: 'running', triage: null, leaseToken: 'lease' });
    expect(await runner.manager.getRepository(AutomationRepairJobEvent).count()).toBe(0);
  });
});
