import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource, EntitySchema, QueryRunner } from 'typeorm';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { User } from '../users/user.entity';
import { AutomationRepairSettingsEntity } from './automation-repair-settings.entity';
import { AutomationRepairSchedulerService } from './automation-repair-scheduler.service';

const url = process.env.REPAIR_TEST_DATABASE_URL;
const pgDescribe = url ? describe : describe.skip;
pgDescribe('daily repair selection (PostgreSQL)', () => {
  let source: DataSource, runner: QueryRunner;
  const repairs = { createForExecution: vi.fn() };
  beforeAll(async () => {
    source = new DataSource({ type: 'postgres', url, synchronize: false, entities: [AutomationRepairSettingsEntity,
      new EntitySchema({ name: 'TestRun', target: TestRun, tableName: 'test_runs', columns: {
        id: { type: Number, primary: true }, projectId: { type: Number }, executionMode: { type: String }, repairAgentEnabled: { type: Boolean }, currentExecutionId: { type: Number },
      } }),
      new EntitySchema({ name: 'ExecutionFixture', tableName: 'test_run_executions', columns: {
        id: { type: Number, primary: true }, status: { type: String }, finishedAt: { type: Date },
      } }),
      new EntitySchema({ name: 'TestRunItem', target: TestRunItem, tableName: 'test_run_items', columns: {
        id: { type: Number, primary: true }, testRunId: { type: Number }, testRunExecutionId: { type: Number }, tcRefId: { type: String }, executionStatus: { type: String },
      } }),
      new EntitySchema({ name: 'User', target: User, tableName: 'users', columns: { id: { type: Number, primary: true }, isSuperAdmin: { type: Boolean } } }),
    ] });
    await source.initialize();
  });
  beforeEach(async () => {
    repairs.createForExecution.mockReset();
    runner = source.createQueryRunner(); await runner.connect(); await runner.startTransaction();
    await runner.query('SET LOCAL search_path = pg_temp');
    for (const table of ['automation_repair_settings', 'test_runs', 'test_run_executions', 'test_run_items', 'test_run_ingests', 'users']) {
      await runner.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP`);
    }
    await runner.query(`INSERT INTO users (id,"auth0Sub",email,name,"isSuperAdmin") VALUES (-5,'repair-schedule-test','test@example.invalid','Schedule test',true)`);
    await runner.query(`INSERT INTO automation_repair_settings ("projectId","queueMode","dailyTime","timeZone","scheduledByUserId","nextScheduledAt") VALUES (-1,'daily','02:00','Asia/Jakarta',-5,NOW()-interval '1 minute')`);
    for (let n = 1; n <= 4; n++) {
      await runner.query(`INSERT INTO test_runs (id,name,"projectId","executionMode","repairAgentEnabled","currentExecutionId") VALUES ($1,'Schedule test',-1,'automated',$2,$3)`, [-n, n !== 4, -100 - n]);
      await runner.query(`INSERT INTO test_run_executions (id,"testRunId","executionIndex",status,"finishedAt") VALUES ($1,$2,1,$3,NOW())`, [-100 - n, -n, n === 3 ? 'pending' : 'failed']);
      await runner.query(`INSERT INTO test_run_items (id,"testRunId","testRunExecutionId","testCaseId","tcRefId","executionStatus") VALUES ($1,$2,$3,1,'TC-1','failed')`, [-200 - n, -n, -100 - n]);
      if (n !== 2) await runner.query(`INSERT INTO test_run_ingests (id,"idempotencyKey","testRunId","testRunExecutionId") VALUES ($1,$2,$3,$4)`, [-300 - n, `schedule-${n}`, -n, -100 - n]);
    }
  });
  afterEach(async () => { await runner.rollbackTransaction(); await runner.release(); });
  afterAll(async () => { if (source?.isInitialized) await source.destroy(); });
  it('queues a fully ingested failed execution and excludes missing reports, pending runs and opt-outs', async () => {
    // The scheduler's dedicated connection remains inside this rollback-only fixture.
    const wrapped = { connect: async () => {}, release: async () => {}, query: runner.query.bind(runner), manager: runner.manager };
    const service = new AutomationRepairSchedulerService({ createQueryRunner: () => wrapped } as never,
      runner.manager.getRepository(AutomationRepairSettingsEntity), repairs as never, { getUserProjectRoles: vi.fn().mockResolvedValue([]) } as never);
    await service.queueDue();
    expect(repairs.createForExecution).toHaveBeenCalledTimes(1);
    expect(repairs.createForExecution).toHaveBeenCalledWith(-1, -5, { executionId: -101, itemIds: [-201] });
    const saved = await runner.manager.findOneByOrFail(AutomationRepairSettingsEntity, { projectId: -1 });
    expect(saved.scheduleError).toBeNull(); expect(saved.nextScheduledAt!.getTime()).toBeGreaterThan(Date.now());
  });
});
