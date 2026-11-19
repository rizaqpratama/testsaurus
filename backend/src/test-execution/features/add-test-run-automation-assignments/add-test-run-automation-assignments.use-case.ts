import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  TestRunAutomationAssignmentsResult,
  assignLayoutSlotsToJob,
  buildLayoutSelectionSlots,
  findLayoutSlotJobIndex,
  normalizeExecutionLayout,
  type LayoutSelectionSlot,
} from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { expandScenarioOutline } from '../../../test-management/public/gherkin';
import { TestRunAutomationConfig } from '../../domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../../domain/test-run-configured-test-case.entity';
import { TestRun } from '../../domain/test-run.entity';
import { ExecutionPlanning } from '../../domain/execution-planning';
import { AddTestRunAutomationAssignmentsDto } from './add-test-run-automation-assignments.dto';

type OutlineSelection = { testCaseId: number; rowIndexes: number[] };

/**
 * Appends cases to one job of an automated run's saved settings. Only the next
 * build is affected: no execution or item is created or changed here.
 */
@Injectable()
export class AddTestRunAutomationAssignmentsUseCase {
  constructor(
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly catalog: ExecutionCatalogFacade,
    private readonly dataSource: DataSource,
    private readonly planning: ExecutionPlanning,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { id: number; dto: AddTestRunAutomationAssignmentsDto; actor?: AuditActor }): Promise<TestRunAutomationAssignmentsResult> {
    const { id, dto, actor = { id: null, sub: null } } = input;
    const refs = new Map<number, Set<number> | null>();
    for (const ref of dto.refs) {
      const previous = refs.get(ref.testCaseId);
      if (previous === null) continue;
      if (!ref.rowIndexes?.length) refs.set(ref.testCaseId, null);
      else refs.set(ref.testCaseId, new Set([...(previous ?? []), ...ref.rowIndexes]));
    }
    const newIds = [...refs.keys()];
    const configurationWithSummary = async (assignment: TestRunAutomationAssignmentsResult['assignment']): Promise<TestRunAutomationAssignmentsResult> => ({
      ...(await this.planning.getAutomationConfiguration(id)),
      assignment,
    });

    const outcome = await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${id} not found`);
      if (run.executionMode !== 'automated' || !run.testSuiteId) {
        throw new BadRequestException('Only automated test runs have automation configuration');
      }
      const config = await em.findOne(TestRunAutomationConfig, {
        where: { testRunId: id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!config) throw new NotFoundException(`Automation configuration for test run #${id} not found`);
      if (dto.expectedVersion != null && config.version !== dto.expectedVersion) {
        throw new ConflictException('Automation configuration changed since it was opened. Reload the latest settings.');
      }
      if (!config.executionLayout) {
        throw new BadRequestException('Execution layout is required for automated test runs');
      }

      let layout = normalizeExecutionLayout(config.executionLayout);
      const jobIndex = layout.jobs.findIndex((job) => job.id === dto.jobId);
      if (jobIndex < 0) {
        throw new BadRequestException(`Job "${dto.jobId}" does not exist in this run's execution layout`);
      }

      const configured = await em.find(TestRunConfiguredTestCase, { where: { testRunId: id } });
      const configuredIds = new Set(configured.map((row) => row.testCaseId));
      const nextIds = [...new Set([...configuredIds, ...newIds])];
      const allCases = await this.catalog.snapshots(nextIds, this.transactions.current());
      const foundIds = new Set(allCases.map((testCase) => testCase.id));
      const missingIds = newIds.filter((testCaseId) => !foundIds.has(testCaseId));
      if (missingIds.length) throw new NotFoundException(`Test cases not found: ${missingIds.join(', ')}`);
      const outlineRowCountByCase: Record<number, number> = {};
      for (const testCase of allCases) {
        const expanded = expandScenarioOutline(testCase.content ?? '');
        if (expanded?.rows.length) outlineRowCountByCase[testCase.id] = expanded.rows.length;
      }

      // skipExisting leaves cases that already sit on a job where they are. A
      // configured case that sits on no job is not skipped: it gets assigned.
      const currentSelections = config.outlineSelections ?? [];
      const skippedTestCaseIds = dto.skipExisting
        ? newIds.filter((testCaseId) => configuredIds.has(testCaseId) &&
          buildLayoutSelectionSlots([testCaseId], currentSelections, outlineRowCountByCase)
            .some((slot) => findLayoutSlotJobIndex(layout, slot, outlineRowCountByCase, currentSelections) != null))
        : [];
      for (const testCaseId of skippedTestCaseIds) refs.delete(testCaseId);
      const requestedIds = newIds.filter((testCaseId) => refs.has(testCaseId));
      if (!requestedIds.length) {
        return {
          projectId: run.projectId,
          jobName: layout.jobs[jobIndex].name,
          addedTestCaseIds: [] as number[],
          movedTestCaseIds: [] as number[],
          skippedTestCaseIds,
          changed: false,
          versions: { before: config.version, after: config.version },
        };
      }

      const newIdSet = new Set(requestedIds);
      const newCases = allCases.filter((testCase) => newIdSet.has(testCase.id));
      const invalidCases = newCases.filter((testCase) =>
        testCase.projectId !== run.projectId ||
        testCase.isEmbedded ||
        testCase.folder?.testSuiteId !== run.testSuiteId,
      );
      if (invalidCases.length) {
        throw new BadRequestException('All configured test cases must be non-embedded cases from the test run suite');
      }
      this.planning.assertTestCasesRunnable(newCases);

      // A newly added case carries its requested rows as the outline selection;
      // an already configured case only widens an existing selection.
      const selections = new Map<number, OutlineSelection>(
        (config.outlineSelections ?? []).map((selection) => [selection.testCaseId, { testCaseId: selection.testCaseId, rowIndexes: [...selection.rowIndexes] }]),
      );
      for (const [testCaseId, rows] of refs) {
        if (!rows || !outlineRowCountByCase[testCaseId]) continue;
        const existing = selections.get(testCaseId);
        if (!configuredIds.has(testCaseId)) {
          selections.set(testCaseId, { testCaseId, rowIndexes: [...rows].sort((a, b) => a - b) });
        } else if (existing) {
          selections.set(testCaseId, { testCaseId, rowIndexes: [...new Set([...existing.rowIndexes, ...rows])].sort((a, b) => a - b) });
        }
      }
      const nextSelections = [...selections.values()];
      this.planning.validateOutlineSelections(allCases, nextSelections);

      const slots: LayoutSelectionSlot[] = [];
      for (const [testCaseId, rows] of refs) {
        if (rows && outlineRowCountByCase[testCaseId]) {
          slots.push(...[...rows].sort((a, b) => a - b).map((outlineIdx) => ({ testCaseId, outlineIdx })));
        } else {
          slots.push(...buildLayoutSelectionSlots([testCaseId], nextSelections, outlineRowCountByCase));
        }
      }
      const movedTestCaseIds = [...new Set(slots
        .filter((slot) => configuredIds.has(slot.testCaseId))
        .filter((slot) => {
          const current = findLayoutSlotJobIndex(layout, slot, outlineRowCountByCase, (config.outlineSelections ?? []));
          return current != null && current !== jobIndex;
        })
        .map((slot) => slot.testCaseId))];

      layout = assignLayoutSlotsToJob(layout, jobIndex, slots, outlineRowCountByCase, nextSelections);
      layout = this.planning.validateExecutionLayoutForSave(layout, run.projectId, allCases, nextIds, nextSelections);

      await em.update(TestRunAutomationConfig, { testRunId: id }, {
        version: config.version + 1,
        outlineSelections: nextSelections,
        executionLayout: layout,
      });
      const configuredNowIds = requestedIds.filter((testCaseId) => !configuredIds.has(testCaseId));
      // Configured cases that sat on no job count as added: they are assigned now, not moved.
      const addedTestCaseIds = dto.skipExisting ? requestedIds : configuredNowIds;
      if (configuredNowIds.length) {
        await em.insert(TestRunConfiguredTestCase, configuredNowIds.map((testCaseId) => ({ testRunId: id, testCaseId })));
      }
      return {
        projectId: run.projectId,
        jobName: layout.jobs[jobIndex].name,
        addedTestCaseIds,
        movedTestCaseIds,
        skippedTestCaseIds,
        changed: true,
        versions: { before: config.version, after: config.version + 1 },
      };
    });

    if (outcome.changed) {
      this.auditLog?.log('TestRun', id, outcome.projectId, 'updated', actor, {
        action: 'automation_assignments_added',
        jobId: dto.jobId,
        jobName: outcome.jobName,
        addedTestCaseIds: outcome.addedTestCaseIds,
        movedTestCaseIds: outcome.movedTestCaseIds,
        skippedTestCaseIds: outcome.skippedTestCaseIds,
        configurationVersion: outcome.versions,
      });
    }
    return configurationWithSummary({
      addedTestCaseIds: outcome.addedTestCaseIds,
      movedTestCaseIds: outcome.movedTestCaseIds,
      skippedTestCaseIds: outcome.skippedTestCaseIds,
    });
  }
}
