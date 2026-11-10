import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type StepStatus } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { IdentityAuditFacade, } from '../../identity/public/identity-audit.facade';
import { AuditActor, computeDiff } from '../../identity/public/audit-record';
import { extractRawContent } from '../../test-management/public/gherkin';
import { UpdateTestRunItemDto } from './update-test-run-item.dto';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunItem } from './test-run-item.entity';
import { InvalidTestCaseReferenceError, normalizeTcRefId } from './test-run-reference';
import { TestRun } from './test-run.entity';
import {
  TestRunItemUpdateResult,
  ItemUpdateAuthContext,
  deriveOutlineParentStatus,
  snapshotTestRunItem,
  isStepStatusRecord,
  RESULT_FIELDS,
} from './test-run-support';
import { TestRunReader } from './test-run-reader';

@Injectable()
export class ManualExecutionState {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly reader: TestRunReader,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
  ) {}

  /**
   * Mirrors onto the run AND persists it.
   *
   * Writes the mirrored columns directly instead of saving the run entity: the
   * runs handed around here are hydrated by findOne() (items, currentExecution,
   * suite relations), and persisting that whole graph is both needless and
   * fragile — a failure there used to abort the dispatch after the execution had
   * already been created, leaving the run stuck on its pre-dispatch status.
   */
  async persistCurrentExecutionMirror(
    run: TestRun,
    execution: TestRunExecution,
  ): Promise<boolean> {
    if (!this.mirrorCurrentExecutionToRun(run, execution)) return false;
    await this.runRepo.update(run.id, {
      status: run.status,
      branch: run.branch,
      commit: run.commit,
      githubRunId: run.githubRunId,
      githubWorkflowUrl: run.githubWorkflowUrl,
      githubCheckRunId: run.githubCheckRunId,
      githubActorUserId: run.githubActorUserId,
      callbackReceivedAt: run.callbackReceivedAt,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
    });
    return true;
  }

  /**
   * The run-level status/timestamps/integration columns mirror the CURRENT
   * execution (list pages, filters and archival policies read them). Copies the
   * execution's state onto the run iff it is the current one.
   */
  private mirrorCurrentExecutionToRun(run: TestRun, execution: TestRunExecution): boolean {
    if (execution.id !== run.currentExecutionId) return false;
    run.status = execution.status;
    run.branch = execution.branch;
    run.commit = execution.commit;
    run.githubRunId = execution.githubRunId;
    run.githubWorkflowUrl = execution.githubWorkflowUrl;
    run.githubCheckRunId = execution.githubCheckRunId;
    run.githubActorUserId = execution.githubActorUserId;
    run.callbackReceivedAt = execution.callbackReceivedAt;
    run.startedAt = execution.startedAt;
    run.finishedAt = execution.finishedAt;
    return true;
  }

  private deriveManualRunStatus(items: TestRunItem[]): TestRun['status'] {
    const leaves = items.filter((item) => !(item.parentOutlineId == null && /^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps))));
    if (!leaves.length) return 'not_started';
    const notExecutedCount = leaves.filter((entry) => entry.executionStatus === 'not_executed').length;
    if (notExecutedCount === leaves.length) return 'not_started';
    if (notExecutedCount === 0) return 'completed';
    return 'in_progress';
  }

  /**
   * Manual runs derive their status from item results — per execution. Writes
   * to the execution row and mirrors onto the run only when the execution is
   * the run's current one (edits to historical builds must not move the run).
   */
  async reconcileManualExecutionState(
    run: TestRun,
    execution: TestRunExecution,
    items: TestRunItem[],
  ): Promise<void> {
    if (run.executionMode !== 'manual') return;

    const nextStatus = this.deriveManualRunStatus(items);
    const now = new Date();
    const beforeStatus = execution.status;
    const beforeStartedAt = execution.startedAt;
    const beforeFinishedAt = execution.finishedAt;

    if (nextStatus === 'not_started') {
      execution.startedAt = null;
      execution.finishedAt = null;
    } else if (nextStatus === 'in_progress') {
      execution.startedAt = execution.startedAt ?? now;
      execution.finishedAt = null;
    } else if (nextStatus === 'completed') {
      execution.startedAt = execution.startedAt ?? now;
      execution.finishedAt = now;
    }

    if (execution.status !== nextStatus) {
      execution.status = nextStatus;
    }

    const changed =
      execution.status !== beforeStatus ||
      execution.startedAt?.getTime() !== beforeStartedAt?.getTime() ||
      execution.finishedAt?.getTime() !== beforeFinishedAt?.getTime();

    if (changed) {
      await this.executionRepo.save(execution);
      await this.persistCurrentExecutionMirror(run, execution);
    }
  }

  async applyItemUpdate(
    item: TestRunItem,
    dto: UpdateTestRunItemDto,
    actor: AuditActor,
    auth: ItemUpdateAuthContext,
  ): Promise<TestRunItemUpdateResult> {
    // Automated results are pipeline-owned. API keys may report one selected
    // executable outline child; JWT users retain triage-only access. Structural
    // parents are always derived, including for API-key callers.
    const parentRun = await this.runRepo.findOne({ where: { id: item.testRunId } });
    if (parentRun?.executionMode === 'automated') {
      const attempted = RESULT_FIELDS.filter((field) => dto[field] !== undefined);
      if (attempted.length > 0) {
        if (!auth.isApiKey) {
          throw new ForbiddenException(
            `Test results on an automated run are set by the pipeline and cannot be edited manually (attempted: ${attempted.join(', ')})`,
          );
        }
        if (item.parentOutlineId == null || item.outlineIdx == null || item.tcRefId == null) {
          throw new BadRequestException('Automated result writes are only allowed for selected outline child items');
        }
      }
    }

    if (dto.stepStatuses !== undefined && dto.stepStatuses !== null) {
      if (Array.isArray(dto.stepStatuses)) {
        if (!dto.stepStatuses.every(isStepStatusRecord)) {
          throw new BadRequestException('stepStatuses must be an array of step status records');
        }
        item.stepStatuses = dto.stepStatuses as StepStatus[];
      } else if (typeof dto.stepStatuses === 'string') {
        let parsed: unknown;
        try {
          parsed = JSON.parse(dto.stepStatuses);
        } catch {
          throw new BadRequestException('stepStatuses must be valid JSON');
        }
        if (!Array.isArray(parsed) || !parsed.every(isStepStatusRecord)) {
          throw new BadRequestException('stepStatuses must be a JSON array of step status records');
        }
        item.stepStatuses = parsed as StepStatus[];
      }
    }

    const before = snapshotTestRunItem(item);

    if (dto.executionStatus !== undefined) {
      item.executionStatus = dto.executionStatus;
      const isOutlineParent = item.parentOutlineId == null && /^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps));
      if (isOutlineParent) {
        const children = await this.itemRepo.find({ where: { parentOutlineId: item.id } });
        if (!children.length) throw new BadRequestException('An empty Scenario Outline parent cannot be executed');
        for (const child of children) child.executionStatus = dto.executionStatus;
        await this.itemRepo.save(children);
      }
    }

    if (dto.assignedTo !== undefined) item.assignedTo = dto.assignedTo;
    if (dto.notes !== undefined) item.notes = dto.notes;
    let saved = await this.itemRepo.save(item);
    if (saved.parentOutlineId != null) {
      const siblings = await this.itemRepo.find({ where: { parentOutlineId: saved.parentOutlineId } });
      const parent = await this.itemRepo.findOne({ where: { id: saved.parentOutlineId } });
      if (parent) {
        parent.executionStatus = deriveOutlineParentStatus(siblings);
        await this.itemRepo.save(parent);
      }
    }

    const run = await this.runRepo.findOne({ where: { id: saved.testRunId } });
    const execution = saved.testRunExecutionId
      ? await this.executionRepo.findOne({ where: { id: saved.testRunExecutionId } })
      : null;
    let executionItems: TestRunItem[] = [];
    if (execution) {
      executionItems = await this.itemRepo.find({ where: { testRunExecutionId: execution.id } });
      if (run) {
        await this.reconcileManualExecutionState(run, execution, executionItems);
      }
    } else if (run) {
      executionItems = await this.itemRepo.find({ where: { testRunId: run.id } });
    }

    const after = snapshotTestRunItem(saved);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      // A purged source leaves item.testCase null; the run still knows its project.
      const projectId = run?.projectId ?? item.testCase?.projectId ?? 0;
      this.auditLog?.log('TestRunItem', saved.id, projectId, 'updated', actor, { before, after, changes });
    }
    const summary = this.reader.computeExecutionSummary(executionItems.length ? executionItems : [saved]);
    return {
      item: saved,
      run: {
        id: run?.id ?? saved.testRunId,
        status: run?.status ?? 'not_started',
        startedAt: run?.startedAt ?? null,
        finishedAt: run?.finishedAt ?? null,
        summary,
      },
      execution: execution
        ? {
            id: execution.id,
            executionIndex: execution.executionIndex,
            status: execution.status,
            startedAt: execution.startedAt,
            finishedAt: execution.finishedAt,
            summary,
          }
        : undefined,
    };
  }

  async resolveExecutableItemByTcRefId(
    testRunId: number,
    executionId: number,
    rawTcRefId: string,
  ): Promise<TestRunItem> {
    let tcRefId: string;
    try {
      tcRefId = normalizeTcRefId(rawTcRefId);
    } catch (error) {
      if (error instanceof InvalidTestCaseReferenceError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    const item = await this.reader.withLiveCatalogItems(() => this.itemRepo.findOne({
      where: {
        testRunId,
        testRunExecutionId: executionId,
        tcRefId,
      },
      relations: ['artifacts'],
    }), 0);
    if (!item) {
      throw new NotFoundException(
        `Executable item ${tcRefId} was not selected for test run #${testRunId}, execution #${executionId}`,
      );
    }
    return item;
  }
}
