import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { DataSource, EntitySchema, type QueryRunner } from 'typeorm';
import { TestRun } from '../test-runs/test-run.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import { AutomationRepairReviewService } from './automation-repair-review.service';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import { AutomationRepairReview } from './automation-repair-review.entity';
import { repairHash } from './automation-repair-context.service';

const databaseUrl = process.env.REPAIR_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;
describePostgres(
  'QA review persistence and proposal fencing (PostgreSQL)',
  () => {
    let source: DataSource;
    let runner: QueryRunner;
    let service: AutomationRepairReviewService;
    const dto = {
      attemptNumber: 1,
      patchDigest: repairHash('proposal'),
      itemIds: [901],
      verdict: 'request_changes' as const,
      explanation: 'Preserve the documented expectation',
      validation: 'not_run' as const,
      validationNote: '',
    };
    beforeAll(async () => {
      source = new DataSource({
        type: 'postgres',
        url: databaseUrl,
        entities: [
          AutomationRepairJob,
          AutomationRepairAttempt,
          AutomationRepairReview,
          AutomationRepairJobEvent,
          new EntitySchema({
            name: 'TestRun',
            target: TestRun,
            tableName: 'test_runs',
            columns: {
              id: { type: Number, primary: true },
              projectId: { type: Number },
              repairAgentEnabled: { type: Boolean },
              repairContext: { type: 'jsonb', nullable: true },
            },
          }),
        ],
        synchronize: false,
      });
      await source.initialize();
    });
    beforeEach(async () => {
      runner = source.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      await runner.query('SET LOCAL search_path = pg_temp');
      for (const table of [
        'test_runs',
        'automation_repair_jobs',
        'automation_repair_attempts',
        'automation_repair_job_events',
        'automation_repair_reviews',
      ]) {
        await runner.query(
          `CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP`,
        );
        await runner.query(`CREATE TEMP SEQUENCE ${table}_qa_test_ids`);
        await runner.query(
          `ALTER TABLE ${table} ALTER COLUMN id SET DEFAULT nextval('${table}_qa_test_ids')`,
        );
      }
      await runner.query(
        `INSERT INTO test_runs (id, name, "projectId", "repairAgentEnabled") VALUES (-116, 'QA review fixture', 1, true)`,
      );
      await runner.query(
        `INSERT INTO automation_repair_jobs (id, "projectId", "testRunId", "executionId", "createdByUserId", "dedupeKey", "repositoryOwner", "repositoryName", "sourceCommit", failures, status, phase, "attemptCount", "patchDiff", "decisionContext")
      VALUES (-700, 1, -116, 155, 1, 'qa-review-fixture', 'qa', 'repo', $1, $2, 'patch_ready', 'finished', 1, 'proposal', $3)`,
        [
          'a'.repeat(40),
          JSON.stringify([{ itemId: 901, refId: 'TC-901' }]),
          JSON.stringify({
            protocolVersion: 2,
            context: null,
            sources: [],
            comparisons: [],
            limitations: [],
          }),
        ],
      );
      await runner.query(
        `INSERT INTO automation_repair_attempts ("jobId", "attemptNumber", status, phase, "startedAt", "patchDiff", result, "decisionContext") VALUES (-700, 1, 'patch_ready', 'finished', NOW(), 'proposal', '{"validation":"not_run"}', '{"protocolVersion":2}')`,
      );
      service = new AutomationRepairReviewService(
        {
          transaction: (callback) => runner.manager.transaction(callback),
        } as never,
        {
          getForRun: async () =>
            runner.manager
              .getRepository(AutomationRepairJob)
              .findOneByOrFail({ id: -700 }),
        } as never,
        { check: async () => [] } as never,
      );
    });
    afterEach(async () => {
      if (runner?.isTransactionActive) await runner.rollbackTransaction();
      await runner?.release();
    });
    afterAll(async () => {
      if (source?.isInitialized) await source.destroy();
    });
    it('keeps earlier verdicts and human validation separate from worker metadata', async () => {
      await service.review(-116, -700, 1, dto);
      await service.review(-116, -700, 1, {
        ...dto,
        verdict: 'accept',
        validation: 'passed',
        validationNote: 'Human-reported fixture command',
      });
      const reviews = await runner.manager
        .getRepository(AutomationRepairReview)
        .find({ order: { id: 'ASC' } });
      expect(reviews.map((r) => r.verdict)).toEqual([
        'request_changes',
        'accept',
      ]);
      expect(reviews[1].validation).toBe('passed');
      expect(
        (
          await runner.manager
            .getRepository(AutomationRepairAttempt)
            .findOneByOrFail({ jobId: -700 })
        ).result?.validation,
      ).toBe('not_run');
      expect(
        (
          await runner.manager
            .getRepository(AutomationRepairJob)
            .findOneByOrFail({ id: -700 })
        ).status,
      ).toBe('patch_ready');
    });
    it('queues one explicit revision while retaining the original attempt and refusing stale work', async () => {
      await service.review(-116, -700, 1, dto);
      const review = await runner.manager
        .getRepository(AutomationRepairReview)
        .findOneByOrFail({ jobId: -700 });
      await service.revise(-116, -700, review.id);
      await expect(service.revise(-116, -700, review.id)).rejects.toThrow(
        /Wait/,
      );
      await expect(service.review(-116, -700, 1, dto)).rejects.toThrow(/Wait/);
      expect(
        (
          await runner.manager
            .getRepository(AutomationRepairJob)
            .findOneByOrFail({ id: -700 })
        ).revision?.previousPatch,
      ).toBe('proposal');
      expect(
        await runner.manager
          .getRepository(AutomationRepairAttempt)
          .findOneByOrFail({ jobId: -700 }),
      ).toMatchObject({
        patchDiff: 'proposal',
        decisionContext: { protocolVersion: 2 },
      });
      expect(
        await runner.manager.getRepository(AutomationRepairReview).count(),
      ).toBe(1);
    });
    it('rejects a stale digest without appending a review', async () => {
      await expect(
        service.review(-116, -700, 1, {
          ...dto,
          patchDigest: repairHash('old'),
        }),
      ).rejects.toThrow(/changed/);
      expect(
        await runner.manager.getRepository(AutomationRepairReview).count(),
      ).toBe(0);
    });
  },
);
