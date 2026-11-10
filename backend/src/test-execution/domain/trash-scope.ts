import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import type {
  ExecutionLayout,
  TestCaseDeleteImpactCase,
  TestCaseTrashRemoval as TrashRemovalView,
  TestRunScopeRemoval,
} from '@testsaurus/shared';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { ExecutionCatalogFacade } from '../../test-management/public/execution-catalog.facade';
import { TestCaseTrashRemoval } from './test-case-trash-removal.entity';
import { TestRunAutomationConfig, type StoredOutlineSelection } from './test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './test-run-configured-test-case.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRun } from './test-run.entity';

type ReferencedRunRow = { testCaseId: number; id: number; name: string; status: string; executionMode: 'manual' | 'automated' };

/**
 * Execution's side of test case Trash: what runs reference a case, how a trashed
 * case leaves future scope, and the unreviewed removals a restore can offer back.
 * Existing executions are never touched: they own their own items.
 */
@Injectable()
export class TrashScope {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(TestCaseTrashRemoval) private readonly removals: Repository<TestCaseTrashRemoval>,
    @InjectRepository(TestRunConfiguredTestCase) private readonly configuredRepo: Repository<TestRunConfiguredTestCase>,
    @InjectRepository(TestRunAutomationConfig) private readonly automationConfigRepo: Repository<TestRunAutomationConfig>,
    @InjectRepository(TestRunItem) private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRun) private readonly runRepo: Repository<TestRun>,
    private readonly catalog: ExecutionCatalogFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
  ) {}

  /** Runs holding the cases in a result or in the next build; result runs first, then configured ones. */
  async referencedCases(projectId: number, ids: number[]): Promise<Array<{ testCaseId: number; run: TestCaseDeleteImpactCase['runs'][number] }>> {
    const itemRuns: ReferencedRunRow[] = await this.dataSource.query(
      `SELECT DISTINCT item."testCaseId", run.id, run.name, run.status, run."executionMode"
       FROM test_run_items item JOIN test_runs run ON run.id = item."testRunId"
       WHERE item."testCaseId" = ANY($1::int[]) AND run."projectId" = $2
       ORDER BY run.id`,
      [ids, projectId],
    );
    const configured: ReferencedRunRow[] = await this.dataSource.query(
      `SELECT cfg."testCaseId", run.id, run.name, run.status, run."executionMode"
       FROM test_run_configured_test_cases cfg JOIN test_runs run ON run.id = cfg."testRunId"
       WHERE cfg."testCaseId" = ANY($1::int[]) AND run."projectId" = $2`,
      [ids, projectId],
    );
    const futureKeys = new Set(configured.map((row) => `${row.testCaseId}:${row.id}`));
    return [...itemRuns, ...configured].map((row) => ({
      testCaseId: row.testCaseId,
      run: {
        id: row.id,
        name: row.name,
        status: row.status,
        executionMode: row.executionMode,
        inFutureScope: futureKeys.has(`${row.testCaseId}:${row.id}`),
      },
    }));
  }

  /**
   * Takes the cases out of every run's next-execution scope and records what was
   * removed. History items are stamped so they read as "source in Trash".
   */
  async removeFromFutureScope(projectId: number, caseIds: number[], trashBatchId: string): Promise<void> {
    const configured = await this.configuredRepo.find({ where: { testCaseId: In(caseIds) } });
    const removals: Partial<TestCaseTrashRemoval>[] = configured.map((row) => ({
      projectId, testCaseId: row.testCaseId, trashBatchId, kind: 'configured', testRunId: row.testRunId, payload: {},
    }));
    if (configured.length) await this.configuredRepo.delete({ testCaseId: In(caseIds) });

    const runIds = [...new Set(configured.map((row) => row.testRunId))];
    if (runIds.length) {
      const configs = await this.automationConfigRepo.find({ where: { testRunId: In(runIds) }, lock: { mode: 'pessimistic_write' } });
      const targets = new Set(caseIds);
      for (const config of configs) {
        let changed = false;
        const selections: StoredOutlineSelection[] = [];
        for (const selection of config.outlineSelections ?? []) {
          if (targets.has(selection.testCaseId)) {
            removals.push({
              projectId, testCaseId: selection.testCaseId, trashBatchId, kind: 'outline_selection',
              testRunId: config.testRunId, payload: { rowIndexes: selection.rowIndexes },
            });
            changed = true;
          } else {
            selections.push(selection);
          }
        }
        let layout: ExecutionLayout | null = config.executionLayout;
        if (layout) {
          layout = {
            ...layout,
            jobs: layout.jobs.map((job) => {
              const kept = job.assignments.filter((assignment) => {
                if (!targets.has(assignment.testCaseId)) return true;
                removals.push({
                  projectId, testCaseId: assignment.testCaseId, trashBatchId, kind: 'layout_assignment',
                  testRunId: config.testRunId,
                  payload: { jobId: job.id ?? null, jobName: job.name, rowIndexes: assignment.rowIndexes ?? [] },
                });
                changed = true;
                return false;
              });
              return kept.length === job.assignments.length ? job : { ...job, assignments: kept };
            }),
          };
        }
        if (changed) {
          await this.automationConfigRepo.update({ testRunId: config.testRunId }, {
            outlineSelections: selections,
            executionLayout: layout,
            version: config.version + 1,
          });
        }
      }
    }
    if (removals.length) await this.removals.insert(removals as TestCaseTrashRemoval[]);
    await this.itemRepo.update({ testCaseId: In(caseIds) }, { sourceDeletedAt: new Date() });
  }

  /** A restored case's history items stop reading as trashed; its removed scope is only reported. */
  async restoreCases(caseIds: number[]): Promise<TrashRemovalView[]> {
    await this.itemRepo.update({ testCaseId: In(caseIds) }, { sourceDeletedAt: null });
    return this.loadRemovals(caseIds);
  }

  /** Items keep their snapshot and results: the FK is SET NULL, and `sourceDeletedAt` is stamped first. */
  async purgeCases(caseIds: number[]): Promise<void> {
    await this.dataSource.query(
      'UPDATE test_run_items SET "sourceDeletedAt" = COALESCE("sourceDeletedAt", now()) WHERE "testCaseId" = ANY($1::int[])',
      [caseIds],
    );
  }

  /** Unreviewed removals of the cases that are live (restored) in this project. */
  async pendingScope(projectId: number, caseIds: number[]): Promise<TrashRemovalView[]> {
    const states = await this.catalog.caseStates(caseIds, undefined, this.transactions.current());
    const live = states.filter((state) => state.projectId === projectId && state.deletedAt == null);
    return this.loadRemovals(live.map((state) => state.id));
  }

  private async loadRemovals(caseIds: number[]): Promise<TrashRemovalView[]> {
    if (!caseIds.length) return [];
    const rows = await this.removals.find({ where: { testCaseId: In(caseIds) }, order: { id: 'ASC' } });
    const runIds = [...new Set(rows.map((r) => r.testRunId).filter((id): id is number => id != null))];
    const runs = runIds.length ? await this.runRepo.find({ where: { id: In(runIds) }, select: ['id', 'name'] }) : [];
    const names = new Map(runs.map((run) => [run.id, run.name]));
    return rows
      .filter((row) => row.testRunId == null || names.has(row.testRunId))
      .map((row) => ({
        id: row.id,
        testCaseId: row.testCaseId,
        trashBatchId: row.trashBatchId,
        kind: row.kind,
        testRunId: row.testRunId,
        testRunName: row.testRunId != null ? names.get(row.testRunId) ?? null : null,
        jobName: (row.payload?.jobName as string | undefined) ?? null,
      }));
  }

  /**
   * Future-scope entries removed by test case deletion that nobody has reviewed
   * yet — the repair state shown in run settings and on job pages.
   */
  async scopeRemovalsForRun(testRunId: number): Promise<TestRunScopeRemoval[]> {
    const removals = await this.removals.find({ where: { testRunId }, order: { id: 'ASC' } });
    if (!removals.length) return [];
    const states = await this.catalog.caseStates([...new Set(removals.map((row) => row.testCaseId))], undefined, this.transactions.current());
    const byId = new Map(states.map((state) => [state.id, state]));
    // A purged case has no row left: its removal is dropped, as the original join did.
    return removals
      .filter((row) => byId.has(row.testCaseId))
      .map((row) => {
        const state = byId.get(row.testCaseId)!;
        return {
          id: row.id,
          testCaseId: row.testCaseId,
          refId: state.refId,
          title: state.title,
          kind: row.kind,
          jobName: (row.payload as { jobName?: string } | null)?.jobName ?? null,
          caseState: state.deletedAt ? 'trashed' as const : 'restored' as const,
        };
      });
  }
}
