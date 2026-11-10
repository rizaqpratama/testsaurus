import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { IdentityAuditFacade } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { expandScenarioOutline, extractRawContent, parseStepsWithTables } from '../../../test-management/public/gherkin';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { buildRowTcRefId, normalizeSourceRefId, parseOutlineRowRef } from '../../domain/test-run-reference';
import { TestRunSnapshot } from '../../domain/test-run-snapshot.entity';
import { TestRun } from '../../domain/test-run.entity';
import { ExecutionPlanning } from '../../domain/execution-planning';

@Injectable()
export class AddOutlineExecutionItemUseCase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly planning: ExecutionPlanning,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { runId: number; executionId: number; rowRef: string; actor?: AuditActor }): Promise<{ itemId: number }> {
    const { runId, executionId, rowRef, actor = { id: null, sub: null } } = input;
    const parsed = parseOutlineRowRef(rowRef);
    const result = await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      if (run.executionMode !== 'automated') {
        throw new BadRequestException('Outline row membership is only available for automated runs');
      }
      const execution = await em.findOne(TestRunExecution, {
        where: { id: executionId, testRunId: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!execution) throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
      this.planning.assertDraftExecution(execution);

      const items = await em.find(TestRunItem, {
        where: { testRunExecutionId: executionId, testRunId: runId },
        order: { id: 'ASC' },
      });
      const snapshots = await em.find(TestRunSnapshot, {
        where: { testRunId: runId, testRunExecutionId: executionId },
        order: { id: 'ASC' },
      });
      const matchingSnapshots = snapshots.filter(
        (snapshot) => normalizeSourceRefId(snapshot.snapshotRefId) === parsed.refId,
      );
      if (matchingSnapshots.length === 0) {
        throw new NotFoundException(`Outline ${parsed.refId} not found in execution #${executionId}`);
      }
      if (matchingSnapshots.length > 1) {
        throw new ConflictException(`Outline ${parsed.refId} is ambiguous in execution #${executionId}`);
      }
      const snapshot = matchingSnapshots[0];
      if (snapshot.testCaseId == null) {
        throw new BadRequestException(`Outline ${parsed.refId} has no source test case`);
      }

      const rawContent = extractRawContent(snapshot.snapshotSteps);
      const expanded = expandScenarioOutline(rawContent);
      if (!expanded) {
        throw new BadRequestException(`Test case ${parsed.refId} is not a Scenario Outline`);
      }
      const row = expanded.rows.find((candidate) => candidate.outlineIdx === parsed.outlineIdx);
      if (!row) throw new BadRequestException(`Examples row ${rowRef} is not present in the execution snapshot`);

      const outlineParents = items.filter(
        (item) => item.parentOutlineId == null && item.tcRefId == null && item.testRunSnapshotId === snapshot.id,
      );
      if (outlineParents.length > 1) {
        throw new ConflictException(`Outline ${parsed.refId} has multiple parents in execution #${executionId}`);
      }
      let matchingParent = outlineParents[0];
      if (!matchingParent) {
        matchingParent = await em.save(em.create(TestRunItem, {
          testRunId: runId,
          testRunExecutionId: executionId,
          testCaseId: snapshot.testCaseId,
          testRunSnapshotId: snapshot.id,
          snapshotTags: snapshot.snapshotTags,
          snapshotFolderId: snapshot.snapshotFolderId,
          snapshotBackground: snapshot.snapshotBackground ?? null,
          executionStatus: 'not_executed',
          assignedTo: null,
          notes: null,
          stepStatuses: null,
          parentOutlineId: null,
          outlineIdx: null,
          tcRefId: null,
          snapshotTitle: snapshot.snapshotTitle,
          snapshotSteps: { rawContent },
          snapshotStepsList: parseStepsWithTables(rawContent),
        }));
      }

      const childRef = buildRowTcRefId(parsed.refId, row.outlineIdx)!;
      const existing = items.find((item) => item.parentOutlineId === matchingParent.id && item.tcRefId === childRef);
      if (existing) return existing.id;

      const child = em.create(TestRunItem, {
        testRunId: runId,
        testRunExecutionId: executionId,
        testCaseId: matchingParent.testCaseId,
        testRunSnapshotId: matchingParent.testRunSnapshotId,
        snapshotTags: matchingParent.snapshotTags,
        snapshotFolderId: matchingParent.snapshotFolderId,
        snapshotBackground: matchingParent.snapshotBackground ?? null,
        executionStatus: 'not_executed',
        assignedTo: null,
        notes: null,
        stepStatuses: null,
        parentOutlineId: matchingParent.id,
        outlineIdx: row.outlineIdx,
        tcRefId: childRef,
        snapshotTitle: row.title,
        snapshotSteps: { rawContent: row.rawContent },
        snapshotStepsList: row.steps,
      });
      const saved = await em.save(child);
      return saved.id;
    });
    this.auditLog?.log('TestRun', runId, null, 'updated', actor, {
      action: 'outline_execution_item_added',
      executionId,
      rowRef,
      itemId: result,
    });
    return { itemId: result };
  }
}
