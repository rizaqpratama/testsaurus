import { Inject, Injectable, Optional } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { AuditActor } from '../../../identity/public/audit-record';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { expandScenarioOutline } from '../../../test-management/public/gherkin';
import { TestCaseTrashRemoval } from '../../domain/test-case-trash-removal.entity';
import { TestRunAutomationConfig } from '../../domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../../domain/test-run-configured-test-case.entity';
import { TestRun } from '../../domain/test-run.entity';

@Injectable()
export class ResolveTrashScopeUseCase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly catalog: ExecutionCatalogFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  /**
   * Re-applies reviewed removals (or discards them with `apply: false`). Each
   * applied run bumps its configuration version so a stale editor still conflicts.
   *
   * Re-adding goes through the same rules as saving run settings: the case must be
   * a live, non-embedded case of the run's suite, job assignments need the case in
   * the run's next build, and outline rows must still exist. Anything that no
   * longer fits is skipped and reported — it is never half-applied. Every reviewed
   * row is consumed either way, so the banner does not keep asking.
   */
  async execute(input: {
    projectId: number;
    removalIds: number[];
    apply: boolean;
    actor: AuditActor;
  }): Promise<{ applied: number; skipped: { id: number; reason: string }[] }> {
    const { projectId, removalIds, apply, actor } = input;
    let applied = 0;
    const skipped: { id: number; reason: string }[] = [];
    await this.dataSource.transaction(async (em) => {
      const removals = await em.find(TestCaseTrashRemoval, { where: { id: In(removalIds), projectId }, order: { id: 'ASC' } });
      if (apply && removals.length) {
        const caseIds = [...new Set(removals.map((r) => r.testCaseId))];
        const runIds = [...new Set(removals.map((r) => r.testRunId).filter((id): id is number => id != null))];
        const states = await this.catalog.caseStates(caseIds, { withContent: true }, this.transactions.current());
        const cases = new Map(
          states.filter((state) => state.projectId === projectId && state.deletedAt == null).map((state) => [state.id, state]),
        );
        const runs = new Map((await em.find(TestRun, { where: { id: In(runIds), projectId } })).map((run) => [run.id, run]));
        const configs = new Map(
          (await em.find(TestRunAutomationConfig, { where: { testRunId: In(runIds) }, lock: { mode: 'pessimistic_write' } }))
            .map((config) => [config.testRunId, config]),
        );
        const configured = new Map<number, Set<number>>();
        for (const row of await em.find(TestRunConfiguredTestCase, { where: { testRunId: In(runIds) } })) {
          configured.set(row.testRunId, (configured.get(row.testRunId) ?? new Set()).add(row.testCaseId));
        }
        const touchedConfigs = new Set<number>();
        const skip = (removal: TestCaseTrashRemoval, reason: string) => skipped.push({ id: removal.id, reason });

        for (const removal of removals) {
          const testCase = cases.get(removal.testCaseId);
          const run = removal.testRunId != null ? runs.get(removal.testRunId) : undefined;
          if (!testCase) { skip(removal, 'The test case is not restored.'); continue; }
          if (!run) { skip(removal, 'The test run no longer exists.'); continue; }

          if (removal.kind === 'configured') {
            if (testCase.isEmbedded || testCase.testSuiteId !== run.testSuiteId) {
              skip(removal, 'The test case is no longer in this run\'s test suite (its folder may have been deleted).');
              continue;
            }
            await em.query(
              'INSERT INTO test_run_configured_test_cases ("testRunId", "testCaseId") VALUES ($1, $2) ON CONFLICT DO NOTHING',
              [run.id, testCase.id],
            );
            configured.set(run.id, (configured.get(run.id) ?? new Set()).add(testCase.id));
            applied++;
            continue;
          }

          // Selections and job assignments only make sense for a case that is in the next build.
          if (!configured.get(run.id)?.has(testCase.id)) {
            skip(removal, 'Add the test case back to the next build first.');
            continue;
          }
          const config = configs.get(run.id);
          if (!config) { skip(removal, 'The run has no automation configuration.'); continue; }
          const rowIndexes = (removal.payload.rowIndexes as number[] | undefined) ?? [];

          if (removal.kind === 'outline_selection') {
            const rowCount = expandScenarioOutline(testCase.content ?? '')?.rows.length ?? 0;
            if (!rowCount || rowIndexes.some((index) => index >= rowCount)) {
              skip(removal, 'The scenario outline no longer has those example rows.');
              continue;
            }
            config.outlineSelections = [
              ...(config.outlineSelections ?? []).filter((selection) => selection.testCaseId !== testCase.id),
              { testCaseId: testCase.id, rowIndexes },
            ];
          } else {
            const jobId = removal.payload.jobId as string | null;
            const jobName = removal.payload.jobName as string;
            const job = config.executionLayout?.jobs.find((j) => (jobId ? j.id === jobId : j.name === jobName));
            if (!job) { skip(removal, `The job "${jobName}" no longer exists.`); continue; }
            if (!job.assignments.some((a) => a.testCaseId === testCase.id)) {
              job.assignments.push({ testCaseId: testCase.id, ...(rowIndexes.length ? { rowIndexes } : {}) });
            }
          }
          touchedConfigs.add(run.id);
          applied++;
        }

        // One write and one version bump per run, however many rows changed in it.
        for (const runId of touchedConfigs) {
          const config = configs.get(runId)!;
          await em.update(TestRunAutomationConfig, { testRunId: runId }, {
            outlineSelections: config.outlineSelections,
            executionLayout: config.executionLayout,
            version: config.version + 1,
          });
        }
      }
      if (removals.length) await em.delete(TestCaseTrashRemoval, { id: In(removals.map((r) => r.id)) });
    });
    if (applied) this.auditLog?.log('TestCase', 0, projectId, 'updated', actor, { scopeRestored: applied });
    return { applied, skipped };
  }
}
