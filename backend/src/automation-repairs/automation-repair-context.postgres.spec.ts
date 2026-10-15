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
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { AutomationRepairExpectation } from './automation-repair-review.entity';
import { AutomationRepairContextService } from './automation-repair-context.service';

const url = process.env.REPAIR_TEST_DATABASE_URL;
const describePostgres = url ? describe : describe.skip;
describePostgres('comparable history window (PostgreSQL)', () => {
  let source: DataSource,
    runner: QueryRunner,
    service: AutomationRepairContextService;
  const failure = {
    itemId: 901,
    refId: 'TC-1',
    title: 'Loads',
    steps: ['Then loaded'],
    background: null,
    outlineIndex: null,
  } as any;
  const current = {
    id: -32,
    testRunId: -116,
    executionIndex: 32,
    githubRepoOwner: 'qa',
    githubRepoName: 'repo',
    githubWorkflowFile: 'ci.yml',
    configurationVersion: 1,
    jobPlanYaml: 'plan',
    commit: 'a'.repeat(40),
    createdAt: new Date(),
  } as TestRunExecution;
  beforeAll(async () => {
    source = new DataSource({
      type: 'postgres',
      url,
      synchronize: false,
      entities: [
        AutomationRepairExpectation,
        new EntitySchema<TestRunExecution>({
          name: 'TestRunExecution',
          target: TestRunExecution,
          tableName: 'test_run_executions',
          columns: {
            id: { type: Number, primary: true },
            testRunId: { type: Number },
            executionIndex: { type: Number },
            finishedAt: { type: Date },
            githubRepoOwner: { type: String },
            githubRepoName: { type: String },
            githubWorkflowFile: { type: String },
            configurationVersion: { type: Number },
            jobPlanYaml: { type: String },
            commit: { type: String },
          },
        }),
        new EntitySchema<TestRunItem>({
          name: 'TestRunItem',
          target: TestRunItem,
          tableName: 'test_run_items',
          columns: {
            id: { type: Number, primary: true },
            testRunId: { type: Number },
            testRunExecutionId: { type: Number },
            tcRefId: { type: String },
            executionStatus: { type: String },
            outlineIdx: { type: Number, nullable: true },
            snapshotTitle: { type: String },
            snapshotStepsList: { type: 'jsonb' },
            snapshotSteps: { type: 'jsonb', nullable: true },
            snapshotBackground: { type: String, nullable: true },
          },
          relations: {
            execution: {
              type: 'many-to-one',
              target: 'TestRunExecution',
              joinColumn: { name: 'testRunExecutionId' },
            },
          },
        }),
      ],
    });
    await source.initialize();
  });
  beforeEach(async () => {
    runner = source.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    await runner.query('SET LOCAL search_path = pg_temp');
    for (const table of [
      'test_run_executions',
      'test_run_items',
      'automation_repair_expectations',
    ])
      await runner.query(
        `CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP`,
      );
    for (let i = 1; i <= 33; i++) {
      await runner.query(
        `INSERT INTO test_run_executions (id, "testRunId", "executionIndex", status, "finishedAt", "githubRepoOwner", "githubRepoName", "githubWorkflowFile", "configurationVersion", "jobPlanYaml", commit) VALUES ($1,-116,$2,'completed',NOW(),'qa','repo','ci.yml',1,'plan',$3)`,
        [-i, i, 'a'.repeat(40)],
      );
      await runner.query(
        `INSERT INTO test_run_items (id, "testRunId", "testRunExecutionId", "testCaseId", "tcRefId", "executionStatus", "snapshotTitle", "snapshotStepsList") VALUES ($1,-116,$2,1,'TC-1',$3,'Loads','["Then loaded"]')`,
        [-100 - i, -i, i === 1 || i === 33 ? 'passed' : 'skipped'],
      );
    }
    service = new AutomationRepairContextService(
      {
        getRepository: (entity) => runner.manager.getRepository(entity),
      } as never,
      {} as never,
      {} as never,
    );
  });
  afterEach(async () => {
    if (runner?.isTransactionActive) await runner.rollbackTransaction();
    await runner?.release();
  });
  afterAll(async () => {
    if (source?.isInitialized) await source.destroy();
  });
  it('does not expand beyond 30 completed builds to find an older pass or accept a future pass', async () => {
    const manifest = await service.build(
      { id: -116, projectId: 1, repairContext: null } as any,
      current,
      [failure],
      'qa/repo',
    );
    expect(manifest.comparisons[0].lastPassingExecutionId).toBeNull();
  });
  it('finds a comparable earlier pass without claiming product or environment equivalence', async () => {
    await runner.query(
      `UPDATE test_run_items SET "executionStatus"='passed' WHERE "testRunExecutionId"=-30`,
    );
    const manifest = await service.build(
      { id: -116, projectId: 1, repairContext: null } as any,
      current,
      [failure],
      'qa/repo',
    );
    expect(manifest.comparisons[0]).toMatchObject({
      lastPassingExecutionId: -30,
      lastPassingExecutionIndex: 30,
      comparable: true,
    });
    expect(manifest.comparisons[0].missing).toContain(
      'Product release identity is unavailable',
    );
  });
});
