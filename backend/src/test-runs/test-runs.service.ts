import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { CreateTestRunDto } from './dto/create-test-run.dto';
import { UpdateTestRunDto } from './dto/update-test-run.dto';
import { UpdateTestRunItemDto } from './dto/update-test-run-item.dto';
import { StorageService } from '../storage/storage.service';
import { AuditLogService, AuditActor, computeDiff } from '../audit-log/audit-log.service';
import { JiraCommentAttachment, JiraService } from '../jira/jira.service';
import { UsersService } from '../users/users.service';
import { PostJiraCommentDto } from './dto/post-jira-comment.dto';

const RUN_STATUS_TRANSITIONS: Partial<Record<TestRun['status'], TestRun['status'][]>> = {
  created: ['pending', 'running', 'failed', 'timed_out', 'completed'],
  pending: ['running', 'ingesting', 'timed_out', 'failed', 'completed'],
  running: ['ingesting', 'completed', 'partial', 'failed', 'timed_out'],
  ingesting: ['completed', 'partial', 'failed'],
  partial: ['completed', 'failed'],
  timed_out: ['running', 'ingesting', 'completed', 'failed'],
  failed: ['pending', 'running', 'ingesting', 'completed'],
  not_started: ['in_progress', 'completed', 'created', 'pending', 'running'],
  in_progress: ['completed', 'ingesting', 'partial', 'failed', 'timed_out'],
  completed: [],
};

function snapshotTestRun(run: TestRun): Record<string, any> {
  return {
    name: run.name,
    description: run.description ?? null,
    status: run.status,
    projectId: run.projectId,
    testSuiteId: run.testSuiteId ?? null,
    executionMode: run.executionMode,
    scope: run.scope,
    scopeFilter: run.scopeFilter ?? null,
    branch: run.branch ?? null,
    commit: run.commit ?? null,
    githubRunId: run.githubRunId ?? null,
    githubWorkflowUrl: run.githubWorkflowUrl ?? null,
    callbackReceivedAt: run.callbackReceivedAt ?? null,
    startedAt: run.startedAt ?? null,
    finishedAt: run.finishedAt ?? null,
  };
}

function snapshotTestRunItem(item: TestRunItem): Record<string, any> {
  return {
    executionStatus: item.executionStatus,
    assignedTo: item.assignedTo ?? null,
    notes: item.notes ?? null,
    stepStatuses: item.stepStatuses ?? null,
  };
}

function isStepStatusRecord(value: unknown): value is { index: number; status: string; outlineRow?: number } {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { index?: unknown; status?: unknown; outlineRow?: unknown };
  if (typeof candidate.index !== 'number' || !Number.isFinite(candidate.index)) return false;
  if (typeof candidate.status !== 'string') return false;
  if (candidate.outlineRow !== undefined && (typeof candidate.outlineRow !== 'number' || !Number.isFinite(candidate.outlineRow))) {
    return false;
  }
  return true;
}

@Injectable()
export class TestRunsService {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunArtifact)
    private readonly artifactRepo: Repository<TestRunArtifact>,
    @InjectRepository(TestRunSnapshot)
    private readonly snapshotRepo: Repository<TestRunSnapshot>,
    @InjectRepository(TestCase)
    private readonly testCaseRepo: Repository<TestCase>,
    @InjectRepository(TestSuite)
    private readonly testSuiteRepo: Repository<TestSuite>,
    private readonly storage: StorageService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly jira?: JiraService,
    @Optional() private readonly usersService?: UsersService,
  ) {}

  async findByProject(projectId: number): Promise<TestRun[]> {
    return this.runRepo.find({
      where: { projectId },
      order: { createdAt: 'DESC' },
      relations: ['items'],
    });
  }

  async findByTestCase(
    testCaseId: number,
    limit = 6,
  ): Promise<{ id: number; name: string; status: string; executionStatus: string; createdAt: Date }[]> {
    const items = await this.itemRepo.find({
      where: { testCaseId },
      relations: ['testRun'],
      order: { testRun: { createdAt: 'DESC' } },
      take: limit,
    });
    return items.map((item) => ({
      id: item.testRun.id,
      name: item.testRun.name,
      status: item.testRun.status,
      executionStatus: item.executionStatus,
      createdAt: item.testRun.createdAt,
    }));
  }

  async findOne(id: number): Promise<TestRun> {
    const run = await this.runRepo.findOne({
      where: { id },
      relations: [
        'items',
        'items.testCase',
        'items.testCase.folder',
        'items.testCase.folder.parent',
        'items.testCase.folder.parent.parent',
        'items.artifacts',
      ],
    });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);
    return run;
  }

  async create(projectId: number, dto: CreateTestRunDto, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    if (!dto.testCaseIds?.length) {
      throw new BadRequestException('At least one test case must be selected');
    }

    const selectedTestCaseIds = [...new Set(dto.testCaseIds)];
    const testCases = await this.testCaseRepo.findByIds(selectedTestCaseIds);
    const validIds = new Set(testCases.map((tc) => tc.id));
    const invalid = selectedTestCaseIds.filter((id) => !validIds.has(id));
    if (invalid.length) {
      throw new NotFoundException(`Test cases not found: ${invalid.join(', ')}`);
    }

    let testSuiteId = dto.testSuiteId ?? null;
    if (testSuiteId) {
      const suite = await this.testSuiteRepo.findOne({ where: { id: testSuiteId, projectId } });
      if (!suite) {
        throw new NotFoundException(`Test suite #${testSuiteId} not found`);
      }
    } else {
      const defaultSuite = await this.testSuiteRepo.findOne({ where: { projectId, isDefault: true } });
      testSuiteId = defaultSuite?.id ?? null;
    }

    const run = this.runRepo.create({
      name: dto.name,
      description: dto.description ?? null,
      status: dto.executionMode === 'automated' ? 'created' : 'not_started',
      projectId,
      testSuiteId,
      executionMode: dto.executionMode ?? 'manual',
      scope: dto.scope ?? 'subset',
      scopeFilter: dto.scopeFilter ?? null,
      branch: dto.branch ?? null,
      commit: dto.commit ?? null,
    });
    const savedRun = await this.runRepo.save(run);

    const snapshots = testCases.map((tc) =>
      this.snapshotRepo.create({
        testRunId: savedRun.id,
        testCaseId: tc.id,
        snapshotTitle: tc.title,
        snapshotSteps: { rawContent: tc.content ?? '' },
        snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: tc.folderId ?? null,
      }),
    );
    const savedSnapshots = await this.snapshotRepo.save(snapshots);
    const snapshotByTestCaseId = new Map<number, TestRunSnapshot>(
      savedSnapshots
        .filter((snapshot) => snapshot.testCaseId != null)
        .map((snapshot) => [snapshot.testCaseId as number, snapshot]),
    );

    const items = testCases.map((tc) =>
      this.itemRepo.create({
        testRunId: savedRun.id,
        testCaseId: tc.id,
        testRunSnapshotId: snapshotByTestCaseId.get(tc.id)?.id ?? null,
        snapshotTitle: snapshotByTestCaseId.get(tc.id)?.snapshotTitle ?? tc.title,
        snapshotSteps: snapshotByTestCaseId.get(tc.id)?.snapshotSteps ?? { rawContent: tc.content ?? '' },
        snapshotTags:
          snapshotByTestCaseId.get(tc.id)?.snapshotTags ??
          (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: snapshotByTestCaseId.get(tc.id)?.snapshotFolderId ?? tc.folderId ?? null,
        executionStatus: 'not_executed',
        assignedTo: null,
        notes: null,
      }),
    );
    await this.itemRepo.save(items);

    const result = await this.findOne(savedRun.id);
    this.auditLog?.log('TestRun', result.id, result.projectId, 'created', actor, {
      after: snapshotTestRun(result),
      testCaseIds: selectedTestCaseIds,
    });
    return result;
  }

  async update(id: number, dto: UpdateTestRunDto, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    const run = await this.findOne(id);
    const before = snapshotTestRun(run);

    if (dto.status && dto.status !== run.status) {
      const allowed = RUN_STATUS_TRANSITIONS[run.status] ?? [];
      if (!allowed.includes(dto.status)) {
        throw new BadRequestException(`Invalid status transition: ${run.status} -> ${dto.status}`);
      }
    }

    if (dto.testSuiteId !== undefined) {
      const suite = await this.testSuiteRepo.findOne({ where: { id: dto.testSuiteId, projectId: run.projectId } });
      if (!suite) {
        throw new NotFoundException(`Test suite #${dto.testSuiteId} not found`);
      }
    }

    Object.assign(run, dto);
    await this.runRepo.save(run);
    const updated = await this.findOne(id);
    const after = snapshotTestRun(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }

  async remove(id: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const run = await this.findOne(id);
    const before = snapshotTestRun(run);
    const { id: runId, projectId } = run;
    for (const item of run.items) {
      for (const artifact of item.artifacts) {
        await this.storage.delete(artifact.storedName);
      }
    }
    await this.runRepo.remove(run);
    this.auditLog?.log('TestRun', runId, projectId, 'deleted', actor, { before });
  }

  async updateItem(id: number, dto: UpdateTestRunItemDto, actor: AuditActor = { id: null, sub: null }): Promise<TestRunItem> {
    const item = await this.itemRepo.findOne({
      where: { id },
      relations: ['artifacts', 'testCase', 'testCase.folder'],
    });
    if (!item) throw new NotFoundException(`Test run item #${id} not found`);

    if (dto.stepStatuses !== undefined && dto.stepStatuses !== null) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(dto.stepStatuses);
      } catch {
        throw new BadRequestException('stepStatuses must be valid JSON');
      }
      if (!Array.isArray(parsed) || !parsed.every(isStepStatusRecord)) {
        throw new BadRequestException('stepStatuses must be a JSON array of step status records');
      }
    }

    const before = snapshotTestRunItem(item);
    if (dto.executionStatus !== undefined) item.executionStatus = dto.executionStatus;
    if (dto.assignedTo !== undefined) item.assignedTo = dto.assignedTo;
    if (dto.notes !== undefined) item.notes = dto.notes;
    if (dto.stepStatuses !== undefined) item.stepStatuses = dto.stepStatuses;
    const saved = await this.itemRepo.save(item);

    const run = await this.runRepo.findOne({ where: { id: saved.testRunId } });
    if (run && run.executionMode === 'manual') {
      const runItems = await this.itemRepo.find({ where: { testRunId: run.id } });
      const nextStatus = this.deriveManualRunStatus(runItems);
      if (run.status !== nextStatus) {
        run.status = nextStatus;
        await this.runRepo.save(run);
      }
    }

    const after = snapshotTestRunItem(saved);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      const projectId = item.testCase?.projectId ?? 0;
      this.auditLog?.log('TestRunItem', saved.id, projectId, 'updated', actor, { before, after, changes });
    }
    return saved;
  }

  private deriveManualRunStatus(items: TestRunItem[]): TestRun['status'] {
    if (!items.length) return 'not_started';
    const notExecutedCount = items.filter((entry) => entry.executionStatus === 'not_executed').length;
    if (notExecutedCount === items.length) return 'not_started';
    if (notExecutedCount === 0) return 'completed';
    return 'in_progress';
  }

  async uploadArtifact(
    itemId: number,
    file: Express.Multer.File,
    key: string,
    stepIndex: number | null = null,
  ): Promise<TestRunArtifact> {
    const item = await this.itemRepo.findOne({ where: { id: itemId } });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    await this.storage.upload(file.buffer, key, file.mimetype);

    const artifact = this.artifactRepo.create({
      testRunItemId: itemId,
      originalName: file.originalname,
      storedName: key,
      mimeType: file.mimetype,
      size: file.size,
      stepIndex,
    });
    return this.artifactRepo.save(artifact);
  }

  async postJiraComment(itemId: number, dto: PostJiraCommentDto, actorId: number): Promise<TestRunItem> {
    const actor = await this.usersService?.loadUserWithJiraToken(actorId);
    if (!actor?.jiraToken) {
      throw new BadRequestException('JIRA Personal Access Token not configured. Set it in Settings → Integrations.');
    }

    const baseUrl = actor.jiraBaseUrl || this.jira?.systemBaseUrl;
    if (!baseUrl) {
      throw new BadRequestException('JIRA base URL not configured. Set it in Settings → Integrations.');
    }

    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['testRun', 'testCase', 'testCase.folder', 'artifacts'],
    });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    const creds = { token: actor.jiraToken, baseUrl, userEmail: actor.email };

    // Upload artifacts to Jira and collect links
    const jiraAttachments: JiraCommentAttachment[] = [];
    for (const artifact of item.artifacts ?? []) {
      try {
        const { buffer, contentType } = await this.storage.getObjectBuffer(artifact.storedName);
        const uploaded = await this.jira!.uploadAttachment(dto.ticketId, artifact.originalName, buffer, contentType, creds);
        jiraAttachments.push({
          id: uploaded.id,
          filename: uploaded.filename,
          url: uploaded.url,
          mimeType: artifact.mimeType || contentType,
          stepIndex: artifact.stepIndex,
          thumbnailUrl: uploaded.thumbnailUrl ?? null,
        });
      } catch (err: any) {
        // Log but don't block comment posting if an attachment upload fails
        console.warn(`Failed to upload artifact "${artifact.originalName}" to Jira: ${err.message}`);
      }
    }

    const isCloud = baseUrl.includes('.atlassian.net');
    const commentBody = isCloud
      ? this.jira!.buildAdfComment(item, jiraAttachments, dto.commentBody)
      : this.jira!.buildTextComment(item, jiraAttachments, dto.commentBody);

    const { commentId } = await this.jira!.postComment(dto.ticketId, commentBody, creds);

    item.jiraTicketId = dto.ticketId;
    item.jiraCommentId = commentId;
    item.jiraPostedAt = new Date();

    return this.itemRepo.save(item);
  }

  async deleteArtifact(id: number): Promise<void> {
    const artifact = await this.artifactRepo.findOne({ where: { id } });
    if (!artifact) throw new NotFoundException(`Artifact #${id} not found`);
    await this.storage.delete(artifact.storedName);
    await this.artifactRepo.remove(artifact);
  }

  async addItems(testRunId: number, testCaseIds: number[], actor: AuditActor = { id: null, sub: null }): Promise<TestRunItem[]> {
    if (!testCaseIds || testCaseIds.length === 0) {
      throw new BadRequestException('At least one test case must be provided');
    }
    const run = await this.findOne(testRunId);
    
    // Check if test cases exist and belong to the same project
    const testCases = await this.testCaseRepo.findByIds(testCaseIds);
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
      return run.items; // All test cases are already in the run
    }

    const newItems = newTestCases.map((tc) =>
      this.itemRepo.create({
        testRunId: run.id,
        testCaseId: tc.id,
        executionStatus: 'not_executed',
        assignedTo: null,
        notes: null,
      }),
    );
    const savedItems = await this.itemRepo.save(newItems);
    
    // Log audit
    const addedIds = newTestCases.map(tc => tc.id);
    this.auditLog?.log('TestRun', run.id, run.projectId, 'updated', actor, { 
      action: 'add_items',
      addedTestCaseIds: addedIds,
    });

    const refreshedItemIds = savedItems.map((i) => i.id);
    const refreshedItems = await this.itemRepo.find({
      where: { id: In(refreshedItemIds) },
      relations: ['testCase', 'testCase.folder', 'testCase.folder.parent', 'testCase.folder.parent.parent', 'artifacts'],
    });

    return refreshedItems;
  }

  async removeItem(itemId: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['testRun', 'artifacts'],
    });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    const { testRunId, testCaseId } = item;
    const projectId = item.testRun.projectId;

    for (const artifact of item.artifacts) {
      await this.storage.delete(artifact.storedName);
    }
    await this.itemRepo.remove(item);

    this.auditLog?.log('TestRun', testRunId, projectId, 'updated', actor, { 
      action: 'remove_item',
      removedTestCaseId: testCaseId,
    });
  }
}
