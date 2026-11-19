import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { normalizeSourceRefId } from '../../domain/test-run-reference';
import { TestRunSnapshot } from '../../domain/test-run-snapshot.entity';
import { TestRun } from '../../domain/test-run.entity';
import { getSnapshotBackground } from '../../domain/test-run-support';
import { TestRunReader } from '../../domain/test-run-reader';
import { ManualExecutionState } from '../../domain/manual-execution-state';
import { ExecutionPlanning } from '../../domain/execution-planning';

@Injectable()
export class AddTestRunItemsUseCase {
  constructor(
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    private readonly catalog: ExecutionCatalogFacade,
    private readonly dataSource: DataSource,
    private readonly reader: TestRunReader,
    private readonly manualState: ManualExecutionState,
    private readonly planning: ExecutionPlanning,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { testRunId: number; testCaseIds: number[]; actor?: AuditActor; executionId?: number }): Promise<TestRunItem[]> {
    const { testRunId, testCaseIds, actor = { id: null, sub: null }, executionId } = input;
    if (!testCaseIds || testCaseIds.length === 0) {
      throw new BadRequestException('At least one test case must be provided');
    }
    const run = await this.reader.findOne(testRunId, executionId);
    const execution = run.currentExecution ?? null;
    if (run.executionMode === 'automated') {
      throw new BadRequestException('Automated test-case membership is configured for the next execution and cannot modify execution history');
    }

    // Check if test cases exist and belong to the same project
    const testCases = await this.catalog.snapshots(testCaseIds);
    const validIds = new Set(testCases.map((tc) => tc.id));
    const invalid = testCaseIds.filter((id) => !validIds.has(id));
    if (invalid.length) {
      throw new NotFoundException(`Test cases not found: ${invalid.join(', ')}`);
    }
    const wrongProject = testCases.filter((tc) => tc.projectId !== run.projectId);
    if (wrongProject.length) {
      throw new BadRequestException('All test cases must belong to the same project as the test run');
    }

    // Check for existing items to avoid duplicates
    const existingItems = run.items.map((item) => item.testCaseId);
    const existingSet = new Set(existingItems);
    const newTestCases = testCases.filter((tc) => !existingSet.has(tc.id));

    if (newTestCases.length === 0) {
      return []; // All test cases are already in the run, so nothing was added
    }

    this.planning.assertTestCasesRunnable(newTestCases);

    if (!execution) throw new BadRequestException('Test run has no execution to receive items');

    const savedItems = await this.dataSource.transaction(async (em) => {
      const snapshots = await em.save(newTestCases.map((tc) => em.create(TestRunSnapshot, {
        testRunId: run.id,
        testRunExecutionId: execution.id,
        testCaseId: tc.id,
        snapshotRefId: normalizeSourceRefId(tc.refId),
        snapshotTitle: tc.title,
        snapshotSteps: { rawContent: tc.content ?? '' },
        snapshotBackground: getSnapshotBackground(tc),
        snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: tc.folderId ?? null,
      })));
      const snapshotsByCaseId = new Map(
        snapshots.filter((snapshot) => snapshot.testCaseId != null).map((snapshot) => [snapshot.testCaseId!, snapshot]),
      );
      return this.planning.saveExpandedItems(
        newTestCases,
        snapshotsByCaseId,
        (data) => em.create(TestRunItem, data as Partial<TestRunItem>),
        (data) => em.save(data),
        (data) => em.save(data),
        run.id,
        execution.id,
      );
    });

    const executionItems = await this.itemRepo.find({ where: { testRunExecutionId: execution.id } });
    await this.manualState.reconcileManualExecutionState(run, execution, executionItems);

    // Log audit
    const addedIds = newTestCases.map(tc => tc.id);
    this.auditLog?.log('TestRun', run.id, run.projectId, 'updated', actor, {
      action: 'add_items',
      addedTestCaseIds: addedIds,
    });

    const refreshedItemIds = savedItems.map((i) => i.id);
    const refreshedItems = await this.reader.withLiveCatalogItems(() => this.itemRepo.find({
      where: { id: In(refreshedItemIds) },
      relations: ['artifacts'],
    }), 2);

    return refreshedItems;
  }
}
