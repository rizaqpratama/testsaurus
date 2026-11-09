import { Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade, } from '../../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../../identity/public/audit-record';
import { StorageService } from '../../../platform/public/storage.service';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRunItem } from '../../domain/test-run-item.entity';
import { buildTestRunItemBlueprint } from '../../domain/test-run-item.factory';
import { normalizeSourceRefId } from '../../domain/test-run-reference';
import { TestRunSnapshot } from '../../domain/test-run-snapshot.entity';
import { TestRun } from '../../domain/test-run.entity';
import { snapshotTestRun, getSnapshotBackground } from '../../domain/test-run-support';
import { TestRunReader } from '../../domain/test-run-reader';
import { ManualExecutionState } from '../../domain/manual-execution-state';

@Injectable()
export class SyncTestRunSnapshotsUseCase {
  constructor(
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunSnapshot)
    private readonly snapshotRepo: Repository<TestRunSnapshot>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly catalog: ExecutionCatalogFacade,
    private readonly storage: StorageService,
    private readonly reader: TestRunReader,
    private readonly manualState: ManualExecutionState,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  async execute(input: { id: number; mode: 'all' | 'not_executed_only'; actor?: AuditActor; executionId?: number }): Promise<TestRun> {
    const { id, mode, actor = { id: null, sub: null }, executionId } = input;
    const run = await this.reader.findOne(id, executionId);
    const execution = run.currentExecution ?? null;
    const before = snapshotTestRun(run);

    const itemsByCaseId = new Map<number, TestRunItem[]>();
    for (const item of run.items) {
      const group = itemsByCaseId.get(item.testCaseId) ?? [];
      group.push(item);
      itemsByCaseId.set(item.testCaseId, group);
    }
    const testCaseIds = [...itemsByCaseId.entries()]
      .filter(([, items]) => mode === 'all' || items.every((item) => item.executionStatus === 'not_executed'))
      .map(([testCaseId]) => testCaseId);

    if (!testCaseIds.length) return run;

    const testCases = await this.catalog.snapshots(testCaseIds);
    let syncedItemCount = 0;

    for (const tc of testCases) {
      const existingItems = itemsByCaseId.get(tc.id) ?? [];
      const snapshotPayload = {
        snapshotRefId: normalizeSourceRefId(tc.refId),
        snapshotTitle: tc.title,
        snapshotSteps: { rawContent: tc.content ?? '' },
        snapshotBackground: getSnapshotBackground(tc),
        snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: tc.folderId ?? null,
      };
      const existingSnapshotId = existingItems.find((item) => item.testRunSnapshotId)?.testRunSnapshotId ?? null;
      let snapshot = existingSnapshotId
        ? await this.snapshotRepo.findOne({ where: { id: existingSnapshotId, testRunId: run.id } })
        : null;
      if (snapshot) {
        Object.assign(snapshot, snapshotPayload);
      } else {
        snapshot = this.snapshotRepo.create({
          testRunId: run.id,
          testRunExecutionId: execution?.id ?? existingItems[0]?.testRunExecutionId,
          testCaseId: tc.id,
          ...snapshotPayload,
        });
      }
      snapshot = await this.snapshotRepo.save(snapshot);

      const blueprint = buildTestRunItemBlueprint(
        run.id,
        execution?.id ?? existingItems[0]?.testRunExecutionId!,
        tc,
        snapshot,
      );
      const structuralFields = (source: any) => ({
        testRunSnapshotId: snapshot.id,
        snapshotTitle: source.snapshotTitle,
        snapshotSteps: source.snapshotSteps,
        snapshotStepsList: source.snapshotStepsList,
        snapshotTags: source.snapshotTags,
        snapshotFolderId: source.snapshotFolderId,
        snapshotBackground: source.snapshotBackground ?? null,
        outlineIdx: source.outlineIdx ?? null,
        tcRefId: source.tcRefId ?? null,
      });
      const resetResults = (item: TestRunItem) => {
        if (mode !== 'all') return;
        Object.assign(item, {
          executionStatus: 'not_executed',
          stepStatuses: null,
          notes: null,
          duration: null,
          errorLog: null,
          errorStack: null,
          retryCount: 0,
          attachments: null,
          jiraTicketId: null,
          jiraCommentId: null,
          jiraPostedAt: null,
        });
      };

      const outlineParent = blueprint.children.length > 0 || blueprint.parent.tcRefId == null;
      let parent = outlineParent
        ? existingItems.find((item) => item.parentOutlineId == null && item.tcRefId == null)
        : existingItems.find((item) => item.tcRefId === blueprint.parent.tcRefId);
      if (parent) {
        Object.assign(parent, structuralFields(blueprint.parent), { parentOutlineId: null });
        resetResults(parent);
        parent = await this.itemRepo.save(parent);
      } else {
        parent = await this.itemRepo.save(this.itemRepo.create(blueprint.parent as Partial<TestRunItem>));
      }

      const retainedIds = new Set<number>([parent.id]);
      for (const childBlueprint of blueprint.children) {
        let child = existingItems.find((item) => item.tcRefId === childBlueprint.tcRefId);
        if (child) {
          Object.assign(child, structuralFields(childBlueprint), { parentOutlineId: parent.id });
          resetResults(child);
          child = await this.itemRepo.save(child);
        } else {
          child = await this.itemRepo.save(this.itemRepo.create({
            ...childBlueprint,
            parentOutlineId: parent.id,
          } as Partial<TestRunItem>));
        }
        retainedIds.add(child.id);
      }

      const obsolete = existingItems
        .filter((item) => !retainedIds.has(item.id))
        .sort((a, b) => Number(b.parentOutlineId != null) - Number(a.parentOutlineId != null));
      for (const item of obsolete) {
        for (const artifact of item.artifacts ?? []) await this.storage.delete(artifact.storedName);
        await this.itemRepo.remove(item);
      }
      syncedItemCount += retainedIds.size;
    }

    if (mode === 'all' && execution) {
      execution.status = run.executionMode === 'manual' ? 'not_started' : 'created';
      execution.startedAt = null;
      execution.finishedAt = null;
      execution.callbackReceivedAt = null;
      execution.githubRunId = null;
      execution.githubWorkflowUrl = null;
      execution.githubCheckRunId = null;
      execution.githubActorUserId = null;
      await this.executionRepo.save(execution);
      await this.manualState.persistCurrentExecutionMirror(run, execution);
    }

    const updated = await this.reader.findOne(id, executionId);
    const after = snapshotTestRun(updated);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'sync_snapshots',
      mode,
      syncedItemCount,
      before,
      after,
      changes: computeDiff(before, after),
    });
    return updated;
  }
}
