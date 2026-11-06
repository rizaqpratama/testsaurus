import { Inject, Injectable, Logger, NotFoundException, Optional, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'crypto';
import type { Readable } from 'stream';
import { DataSource, In, Repository } from 'typeorm';
import {
  toReportOutcome,
  type AllureReportOutcome,
  TestRunReportOverview,
  TestRunReportPollStatus,
  TestRunReportScenarioDetail,
  TestRunReportTreeNode,
  TestRunReportTreeResponse,
  TestRunReportTreeView,
} from '@testsaurus/shared';
import { QA_REPORTS_STORAGE } from '../storage/storage.tokens';
import { StorageService } from '../storage/storage.service';
import { StorageModule } from '../storage/storage.module';
import { TestRun } from '../test-execution/domain/test-run.entity';
import { TestRunExecution } from '../test-execution/domain/test-run-execution.entity';
import { TestRunIngest } from '../test-execution/domain/test-run-ingest.entity';
import { TestRunItem } from '../test-execution/domain/test-run-item.entity';
import { parseAllureZip, type ParsedAllureContainer, type ParsedAllureScenario, type ParsedAllureStep } from './allure-zip-parser';
import { TestRunReportAttachment } from '../test-execution/domain/test-run-report-attachment.entity';
import { TestRunReportGeneration } from '../test-execution/domain/test-run-report-generation.entity';
import { TestRunReportScenario } from '../test-execution/domain/test-run-report-scenario.entity';
import { TestRunReportSource } from '../test-execution/domain/test-run-report-source.entity';
import {
  attachmentIndexKeys,
  buildOverviewGroups,
  buildOverviewShell,
  buildScenarioTree,
  emptyStatusCounts,
  incrementOutcome,
  labelPath,
  isAttachmentPreviewable,
  sanitizeDiagnostic,
  serializeStepTree,
  toPollStatus,
} from './report-presenters';
import { computeLatestAttempts, matchScenarioToItems } from './scenario-matcher';

const MAX_GENERATION_ATTEMPTS = 3;
/** A caller can ask for a slice. The report page omits limit and gets the whole tree. */
const MAX_TREE_PAGE = 500;
/** One INSERT stays under Postgres' bind limit. A full suite is hundreds of scenarios and thousands of files. */
const SAVE_CHUNK = 40;

export type ScheduleReportIngestParams = {
  testRunExecutionId: number;
  testRunIngestId: number | null;
  sourceDigest: string;
  githubRunAttempt: number | null;
  storageKey: string;
  zipBuffer?: Buffer;
};

@Injectable()
export class TestRunReportsService {
  private readonly logger = new Logger(TestRunReportsService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(TestRunReportSource)
    private readonly sourceRepo: Repository<TestRunReportSource>,
    @InjectRepository(TestRunReportGeneration)
    private readonly generationRepo: Repository<TestRunReportGeneration>,
    @InjectRepository(TestRunReportScenario)
    private readonly scenarioRepo: Repository<TestRunReportScenario>,
    @InjectRepository(TestRunReportAttachment)
    private readonly attachmentRepo: Repository<TestRunReportAttachment>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunIngest)
    private readonly ingestRepo: Repository<TestRunIngest>,
    private readonly defaultStorage: StorageService,
    @Optional() @Inject(QA_REPORTS_STORAGE) private readonly qaReportsStorage?: StorageService,
  ) {}

  async scheduleFromIngest(params: ScheduleReportIngestParams): Promise<void> {
    const execution = await this.executionRepo.findOne({ where: { id: params.testRunExecutionId } });
    if (!execution) return;

    if (execution.trigger === 'manual') {
      await this.markUnavailable(execution.id, 'Manual executions do not produce Allure reports.');
      return;
    }

    let storageKey = params.storageKey;
    if (params.zipBuffer) {
      storageKey = `test-run-reports/sources/${execution.id}/${params.sourceDigest}.zip`;
      await this.storageForKey(storageKey).upload(params.zipBuffer, storageKey, 'application/zip');
    }

    if (!storageKey) {
      await this.markUnavailable(execution.id, 'No retained Allure source for this build.');
      return;
    }

    const existingSource = await this.sourceRepo.findOne({
      where: { testRunExecutionId: execution.id, sourceDigest: params.sourceDigest },
    });
    if (existingSource) {
      const active = await this.activeGeneration(execution.id);
      if (active && ['queued', 'processing', 'ready', 'unavailable'].includes(active.status)) return;
      await this.queueGeneration(execution.id, existingSource.id);
      return;
    }

    const source = await this.sourceRepo.save(
      this.sourceRepo.create({
        testRunExecutionId: execution.id,
        testRunIngestId: params.testRunIngestId,
        sourceDigest: params.sourceDigest,
        githubRunAttempt: params.githubRunAttempt,
        storageKey,
      }),
    );

    await this.queueGeneration(execution.id, source.id);
  }

  /** Builds ingested before report generation still have a stored zip. Queue that zip once. */
  async scheduleRetainedIngest(executionId: number): Promise<void> {
    const active = await this.activeGeneration(executionId);
    if (active && active.status !== 'superseded') return;

    const ingests = await this.ingestRepo.find({
      where: { testRunExecutionId: executionId },
      order: { id: 'DESC' },
    });
    const retained = ingests.find((ingest) => ingest.rawArtifactKey && ingest.sourceDigest);
    if (!retained?.rawArtifactKey || !retained.sourceDigest) return;

    await this.scheduleFromIngest({
      testRunExecutionId: executionId,
      testRunIngestId: retained.id,
      sourceDigest: retained.sourceDigest,
      githubRunAttempt: retained.githubRunAttempt,
      storageKey: retained.rawArtifactKey,
    });
  }

  private async queueGeneration(executionId: number, sourceId: string): Promise<void> {
    await this.supersedeActiveGenerations(executionId);
    const revision = await this.nextRevision(executionId);
    await this.generationRepo.save(
      this.generationRepo.create({
        testRunExecutionId: executionId,
        sourceId,
        revision,
        status: 'queued',
        claimToken: null,
        attemptCount: 0,
        errorSummary: null,
        publishedAt: null,
        environment: null,
        executor: null,
        overviewCache: null,
      }),
    );
  }

  async markUnavailable(executionId: number, reason: string): Promise<void> {
    await this.supersedeActiveGenerations(executionId);
    const revision = await this.nextRevision(executionId);
    const source = await this.sourceRepo.save(
      this.sourceRepo.create({
        testRunExecutionId: executionId,
        testRunIngestId: null,
        sourceDigest: `unavailable-${revision}`,
        githubRunAttempt: null,
        storageKey: '',
      }),
    );
    await this.generationRepo.save(
      this.generationRepo.create({
        testRunExecutionId: executionId,
        sourceId: source.id,
        revision,
        status: 'unavailable',
        claimToken: null,
        attemptCount: 0,
        errorSummary: sanitizeDiagnostic(reason),
        publishedAt: new Date(),
        environment: null,
        executor: null,
        overviewCache: { ...emptyStatusCounts() },
      }),
    );
  }

  async deleteForTestRun(runId: number): Promise<void> {
    const executions = await this.executionRepo.find({ where: { testRunId: runId }, select: ['id'] });
    const executionIds = executions.map((e) => e.id);
    if (!executionIds.length) return;

    const generations = await this.generationRepo.find({
      where: { testRunExecutionId: In(executionIds) },
      relations: ['source'],
    });
    const storage = this.qaReportsStorage;
    if (storage) {
      for (const generation of generations) {
        const attachments = await this.attachmentRepo.find({ where: { generationId: generation.id } });
        for (const attachment of attachments) {
          await storage.delete(attachment.storageKey).catch(() => undefined);
        }
        if (generation.source?.storageKey) {
          await storage.delete(generation.source.storageKey).catch(() => undefined);
        }
      }
    }
    await this.generationRepo.delete({ testRunExecutionId: In(executionIds) });
    await this.sourceRepo.delete({ testRunExecutionId: In(executionIds) });
  }

  async resolveExecution(projectId: number, runId: number, build: number): Promise<TestRunExecution> {
    const run = await this.runRepo.findOne({ where: { id: runId, projectId } });
    if (!run) throw new NotFoundException(`Test run #${runId} not found`);
    const execution = await this.executionRepo.findOne({ where: { testRunId: runId, executionIndex: build } });
    if (!execution) throw new NotFoundException(`Build #${build} not found for test run #${runId}`);
    return execution;
  }

  async getPollStatus(projectId: number, runId: number, build: number): Promise<TestRunReportPollStatus> {
    const execution = await this.resolveExecution(projectId, runId, build);
    const generation = await this.activeGeneration(execution.id);
    if (!generation) {
      return toPollStatus({ status: 'unavailable', generationId: null, revision: null, errorSummary: 'No report for this build.' });
    }
    return toPollStatus({
      status: generation.status,
      generationId: generation.id,
      revision: generation.revision,
      errorSummary: generation.errorSummary,
    });
  }

  async getOverview(projectId: number, runId: number, build: number): Promise<TestRunReportOverview> {
    const execution = await this.resolveExecution(projectId, runId, build);
    let generation = await this.activeGeneration(execution.id);
    if (!generation || generation.status === 'superseded') {
      await this.scheduleRetainedIngest(execution.id);
      generation = await this.activeGeneration(execution.id);
    }
    const base = buildOverviewShell({
      status: generation?.status ?? 'unavailable',
      generationId: generation?.id ?? null,
      revision: generation?.revision ?? null,
      diagnostic: generation?.errorSummary
        ? sanitizeDiagnostic(generation.errorSummary)
        : generation
          ? null
          : 'Allure report not available for this build.',
      durationMs: null,
      startedAt: execution.startedAt?.toISOString() ?? null,
      finishedAt: execution.finishedAt?.toISOString() ?? null,
      execution: {
        executionIndex: execution.executionIndex,
        executionId: execution.id,
        workflowName: execution.workflowName,
        branch: execution.branch,
        commit: execution.commit,
        trigger: execution.trigger,
      },
      environment: generation?.environment ?? null,
      executor: generation?.executor ?? null,
    });

    if (!generation || generation.status !== 'ready') {
      return base;
    }

    const latest = await this.scenarioRepo.find({
      where: { generationId: generation.id, isLatestAttempt: true },
    });
    const summary = emptyStatusCounts();
    for (const row of latest) {
      incrementOutcome(summary, toReportOutcome(row.originalStatus));
    }
    let durationMs: number | null = null;
    const starts = latest.map((r) => (r.start != null ? Number(r.start) : null)).filter((v): v is number => v != null);
    const stops = latest.map((r) => (r.stop != null ? Number(r.stop) : null)).filter((v): v is number => v != null);
    if (starts.length && stops.length) {
      durationMs = Math.max(...stops) - Math.min(...starts);
    }

    return {
      ...base,
      summary,
      durationMs,
      suites: buildOverviewGroups(latest, 'suites'),
      behaviors: buildOverviewGroups(latest, 'behaviors'),
    };
  }

  async getTree(
    projectId: number,
    runId: number,
    build: number,
    view: TestRunReportTreeView,
    query: {
      q?: string;
      outcome?: AllureReportOutcome;
      tag?: string;
      sort?: 'name' | 'outcome' | 'duration';
      offset?: number;
      limit?: number;
    },
  ): Promise<TestRunReportTreeResponse> {
    const execution = await this.resolveExecution(projectId, runId, build);
    const generation = await this.activeGeneration(execution.id);
    if (!generation) {
      return { status: 'unavailable', view, total: 0, filtered: 0, offset: 0, limit: 0, counts: emptyStatusCounts(), nodes: [] };
    }
    if (generation.status !== 'ready') {
      return { status: generation.status, view, total: 0, filtered: 0, offset: 0, limit: 0, counts: emptyStatusCounts(), nodes: [] };
    }

    const rows = await this.scenarioRepo.find({
      where: { generationId: generation.id, isLatestAttempt: true },
    });
    const total = rows.length;
    let scoped = rows;
    const q = query.q?.trim().toLowerCase();
    if (q) {
      scoped = scoped.filter((r) => {
        const path = labelPath(r.labels, view).join(' / ').toLowerCase();
        return (
          r.name.toLowerCase().includes(q) ||
          r.fullName?.toLowerCase().includes(q) ||
          r.allureUuid.includes(q) ||
          path.includes(q) ||
          r.labels.some((label) => label.value.toLowerCase().includes(q))
        );
      });
    }
    if (query.tag) {
      scoped = scoped.filter((r) => r.labels.some((l) => l.name === 'tag' && l.value === query.tag));
    }
    const counts = emptyStatusCounts();
    for (const row of scoped) incrementOutcome(counts, toReportOutcome(row.originalStatus));
    let filtered = scoped;
    if (query.outcome) {
      filtered = filtered.filter((r) => toReportOutcome(r.originalStatus) === query.outcome);
    }

    const sort = query.sort ?? 'name';
    filtered = [...filtered].sort((a, b) => {
      if (sort === 'duration') {
        const da = a.stop != null && a.start != null ? Number(a.stop) - Number(a.start) : 0;
        const db = b.stop != null && b.start != null ? Number(b.stop) - Number(b.start) : 0;
        return db - da;
      }
      if (sort === 'outcome') return toReportOutcome(a.originalStatus).localeCompare(toReportOutcome(b.originalStatus));
      return a.name.localeCompare(b.name);
    });

    const offset = query.offset ?? 0;
    const limit = query.limit == null ? filtered.length : Math.min(query.limit, MAX_TREE_PAGE);
    const page = filtered.slice(offset, offset + limit);

    const nodes: TestRunReportTreeNode[] = buildScenarioTree(
      page.map((row) => ({
        allureUuid: row.allureUuid,
        name: row.name,
        labels: row.labels,
        originalStatus: row.originalStatus,
        start: row.start != null ? Number(row.start) : null,
        stop: row.stop != null ? Number(row.stop) : null,
        mappingState: row.mappingState,
        testRunItemId: row.testRunItemId,
      })),
      view,
    );

    return {
      status: 'ready',
      view,
      total,
      filtered: filtered.length,
      offset,
      limit,
      counts,
      nodes,
    };
  }

  async getScenarioDetail(
    projectId: number,
    runId: number,
    build: number,
    scenarioUuid: string,
    attemptUuid?: string,
  ): Promise<TestRunReportScenarioDetail> {
    const execution = await this.resolveExecution(projectId, runId, build);
    const generation = await this.activeGeneration(execution.id);
    if (!generation || generation.status !== 'ready') {
      throw new NotFoundException('Report is not ready');
    }

    const selectedUuid = attemptUuid ?? scenarioUuid;
    const scenario = await this.scenarioRepo.findOne({
      where: { generationId: generation.id, allureUuid: selectedUuid },
    });
    if (!scenario) throw new NotFoundException('Scenario not found');

    const historyKey = scenario.historyId;
    const attempts = historyKey
      ? await this.scenarioRepo.find({
          where: { generationId: generation.id, historyId: historyKey },
          order: { attemptOrder: 'ASC' },
        })
      : [scenario];

    const attachments = await this.attachmentRepo.find({
      where: { generationId: generation.id, scenarioUuid: scenario.allureUuid },
    });
    const attachmentIndex = new Map<string, { id: string; name: string; mediaType: string; size: number | null; previewable: boolean }>();
    for (const attachment of attachments) {
      const ref = {
        id: attachment.id,
        name: attachment.displayName,
        mediaType: attachment.mediaType,
        size: attachment.size,
        previewable: isAttachmentPreviewable(attachment.mediaType),
      };
      for (const key of attachmentIndexKeys({
        stepPath: attachment.stepPath,
        fixtureKind: attachment.fixtureKind,
        zipSourcePath: attachment.zipSourcePath,
      })) {
        attachmentIndex.set(key, ref);
      }
    }

    const mapSteps = (steps: Record<string, unknown>[], fixtureKind: string | null = null) =>
      serializeStepTree(steps as ParsedAllureStep[], attachmentIndex, [], fixtureKind);

    const linkedItem = scenario.testRunItemId
      ? await this.itemRepo.findOne({ where: { id: scenario.testRunItemId }, select: ['testCaseId'] })
      : null;

    return {
      status: 'ready',
      uuid: scenario.allureUuid,
      historyId: scenario.historyId,
      name: scenario.name,
      fullName: scenario.fullName,
      outcome: toReportOutcome(scenario.originalStatus),
      statusMessage: scenario.statusDetails?.message ?? null,
      statusTrace: scenario.statusDetails?.trace ?? null,
      start: scenario.start != null ? Number(scenario.start) : null,
      stop: scenario.stop != null ? Number(scenario.stop) : null,
      durationMs:
        scenario.start != null && scenario.stop != null ? Number(scenario.stop) - Number(scenario.start) : null,
      description: scenario.description,
      labels: scenario.labels,
      links: scenario.links,
      parameters: scenario.parameters as unknown as TestRunReportScenarioDetail['parameters'],
      steps: mapSteps(scenario.steps) as unknown as TestRunReportScenarioDetail['steps'],
      setup: mapSteps(scenario.fixtures?.setup ?? [], 'setup') as unknown as TestRunReportScenarioDetail['setup'],
      teardown: mapSteps(scenario.fixtures?.teardown ?? [], 'teardown') as unknown as TestRunReportScenarioDetail['teardown'],
      attachments: attachments
        .filter((a) => !a.stepPath && !a.fixtureKind)
        .map((a) => ({
          id: a.id,
          name: a.displayName,
          mediaType: a.mediaType,
          size: a.size,
          previewable: isAttachmentPreviewable(a.mediaType),
        })),
      mappingState: scenario.mappingState,
      testRunItemId: scenario.testRunItemId,
      testCaseId: linkedItem?.testCaseId ?? null,
      attempts: attempts.map((a) => ({
        uuid: a.allureUuid,
        outcome: toReportOutcome(a.originalStatus),
        start: a.start != null ? Number(a.start) : null,
        stop: a.stop != null ? Number(a.stop) : null,
      })),
      flags: scenario.flags ?? {},
    };
  }

  async getAttachmentFile(
    projectId: number,
    runId: number,
    attachmentId: string,
    mode: 'download' | 'inline',
  ): Promise<{ body: Readable; fileName: string; contentType: string; contentLength: number; inline: boolean }> {
    const attachment = await this.attachmentRepo.findOne({
      where: { id: attachmentId },
      relations: ['generation', 'generation.testRunExecution', 'generation.testRunExecution.testRun'],
    });
    if (!attachment?.generation?.testRunExecution?.testRun) {
      throw new NotFoundException('Attachment not found');
    }
    const run = attachment.generation.testRunExecution.testRun;
    if (run.projectId !== projectId || run.id !== runId) {
      throw new NotFoundException('Attachment not found');
    }

    const storage = this.storageForKey(attachment.storageKey);
    const object = await storage.getObjectStream(attachment.storageKey);
    const inline = mode === 'inline' && isAttachmentPreviewable(attachment.mediaType);
    return {
      body: object.body,
      fileName: attachment.displayName,
      contentType: inline ? attachment.mediaType : 'application/octet-stream',
      contentLength: object.contentLength,
      inline,
    };
  }

  async regenerate(projectId: number, runId: number, build: number): Promise<TestRunReportPollStatus> {
    const execution = await this.resolveExecution(projectId, runId, build);
    const source = await this.sourceRepo.findOne({
      where: { testRunExecutionId: execution.id },
      order: { createdAt: 'DESC' },
    });
    if (!source?.storageKey) {
      throw new BadRequestException('No retained Allure source to regenerate from.');
    }
    await this.supersedeActiveGenerations(execution.id);
    const revision = await this.nextRevision(execution.id);
    await this.generationRepo.save(
      this.generationRepo.create({
        testRunExecutionId: execution.id,
        sourceId: source.id,
        revision,
        status: 'queued',
        claimToken: null,
        attemptCount: 0,
        errorSummary: null,
        publishedAt: null,
        environment: null,
        executor: null,
        overviewCache: null,
      }),
    );
    return this.getPollStatus(projectId, runId, build);
  }

  /** Called by the worker claim loop. */
  async claimNextGeneration(): Promise<string | null> {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query(
        `SELECT id FROM test_run_report_generations
         WHERE status = 'queued'
         ORDER BY "createdAt" ASC
         FOR UPDATE SKIP LOCKED
         LIMIT 1`,
      );
      const id = rows[0]?.id as string | undefined;
      if (!id) return null;
      const token = randomUUID();
      await manager.query(
        `UPDATE test_run_report_generations
         SET status = 'processing', "claimToken" = $2, "attemptCount" = "attemptCount" + 1, "updatedAt" = now()
         WHERE id = $1`,
        [id, token],
      );
      return id;
    });
  }

  async recoverStaleProcessing(): Promise<void> {
    await this.generationRepo
      .createQueryBuilder()
      .update(TestRunReportGeneration)
      .set({ status: 'queued', claimToken: null })
      .where(`status = 'processing'`)
      .execute();
  }

  async processGeneration(generationId: string): Promise<void> {
    const generation = await this.generationRepo.findOne({
      where: { id: generationId },
      relations: ['source', 'testRunExecution'],
    });
    if (!generation || generation.status !== 'processing') return;

    try {
      const stillActive = await this.activeGeneration(generation.testRunExecutionId);
      if (stillActive && stillActive.id !== generation.id) {
        await this.generationRepo.update(generation.id, { status: 'superseded', claimToken: null });
        return;
      }

      if (!generation.source.storageKey) {
        await this.failGeneration(generation, 'Missing Allure source archive.');
        return;
      }

      const storage = this.storageForKey(generation.source.storageKey);
      const { buffer } = await storage.getObjectBuffer(generation.source.storageKey);
      const parsed = await parseAllureZip(buffer);

      if (!parsed.hasAllureResults) {
        await this.generationRepo.update(generation.id, {
          status: 'unavailable',
          errorSummary: sanitizeDiagnostic('This build has no Allure result files.'),
          publishedAt: new Date(),
          claimToken: null,
        });
        return;
      }

      const items = await this.itemRepo.find({ where: { testRunExecutionId: generation.testRunExecutionId } });
      const containerFixtures = this.buildContainerFixtures(parsed.containers);

      const scenarioRows: Partial<TestRunReportScenario>[] = [];
      for (const scenario of parsed.scenarios) {
        const match = matchScenarioToItems(scenario, items);
        const fixtures = containerFixtures.get(scenario.uuid) ?? { setup: [], teardown: [] };
        scenarioRows.push({
          generationId: generation.id,
          allureUuid: scenario.uuid,
          historyId: scenario.historyId,
          allureTestCaseId: scenario.testCaseId,
          fullName: scenario.fullName,
          name: scenario.name,
          originalStatus: scenario.status,
          statusDetails: scenario.statusDetails,
          start: scenario.start != null ? String(scenario.start) : null,
          stop: scenario.stop != null ? String(scenario.stop) : null,
          labels: scenario.labels,
          links: scenario.links,
          parameters: scenario.parameters,
          description: scenario.description,
          steps: scenario.steps as unknown as Record<string, unknown>[],
          fixtures,
          testRunItemId: match.testRunItemId,
          mappingState: match.mappingState,
          isLatestAttempt: false,
          attemptOrder: 0,
          flags: scenario.flags,
        });
      }

      const latestUuids = computeLatestAttempts(
        scenarioRows.map((r) => ({
          historyId: r.historyId ?? null,
          uuid: r.allureUuid!,
          start: r.start != null ? Number(r.start) : null,
        })),
      );
      for (const row of scenarioRows) {
        row.isLatestAttempt = latestUuids.has(row.allureUuid!);
      }

      const historyGroups = new Map<string, Partial<TestRunReportScenario>[]>();
      for (const row of scenarioRows) {
        const key = row.historyId ?? row.allureUuid!;
        const group = historyGroups.get(key) ?? [];
        group.push(row);
        historyGroups.set(key, group);
      }
      for (const group of historyGroups.values()) {
        group.sort((a, b) => (Number(b.start ?? 0) - Number(a.start ?? 0)));
        group.forEach((row, idx) => {
          row.attemptOrder = idx;
        });
      }

      await this.dataSource.transaction(async (manager) => {
        const check = await manager.findOne(TestRunReportGeneration, { where: { id: generation.id } });
        if (!check || check.status !== 'processing') return;

        const active = await this.activeGeneration(generation.testRunExecutionId);
        if (active && active.id !== generation.id) {
          await manager.update(TestRunReportGeneration, { id: generation.id }, { status: 'superseded', claimToken: null });
          return;
        }

        await manager.delete(TestRunReportScenario, { generationId: generation.id });
        await manager.delete(TestRunReportAttachment, { generationId: generation.id });

        for (let index = 0; index < scenarioRows.length; index += SAVE_CHUNK) {
          await manager.save(TestRunReportScenario, scenarioRows.slice(index, index + SAVE_CHUNK));
        }

        const attachmentRows: Partial<TestRunReportAttachment>[] = [];
        for (const scenario of parsed.scenarios) {
          await this.collectAttachmentRefs(parsed, scenario, generation.id, attachmentRows, storage);
        }
        for (let index = 0; index < attachmentRows.length; index += SAVE_CHUNK) {
          const chunk = attachmentRows.slice(index, index + SAVE_CHUNK);
          for (const row of chunk) {
            const zipPath = row.zipSourcePath!;
            const entry = parsed.zipEntries.get(zipPath) ?? [...parsed.zipEntries.entries()].find(([k]) => k.endsWith(zipPath))?.[1];
            if (entry) {
              const buffer = await entry.async('nodebuffer');
              row.size = buffer.length;
              await storage.upload(buffer, row.storageKey!, row.mediaType ?? 'application/octet-stream');
            }
          }
          await manager.save(TestRunReportAttachment, chunk);
        }

        await manager.update(TestRunReportGeneration, { id: generation.id }, {
          status: 'ready',
          publishedAt: new Date(),
          claimToken: null,
          environment: parsed.environment,
          executor: parsed.executor,
          overviewCache: { ...emptyStatusCounts() },
          errorSummary: null,
        });
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Report generation failed';
      await this.failGeneration(generation, message);
    }
  }

  private async failGeneration(generation: TestRunReportGeneration, message: string): Promise<void> {
    const nextAttempt = generation.attemptCount + 1;
    if (nextAttempt >= MAX_GENERATION_ATTEMPTS) {
      await this.generationRepo.update(generation.id, {
        status: 'failed',
        errorSummary: sanitizeDiagnostic(message),
        claimToken: null,
      });
      return;
    }
    await this.generationRepo.update(generation.id, {
      status: 'queued',
      claimToken: null,
      errorSummary: sanitizeDiagnostic(message),
    });
  }

  private buildContainerFixtures(containers: ParsedAllureContainer[]) {
    const childToContainer = new Map<string, ParsedAllureContainer>();
    for (const container of containers) {
      for (const child of container.children) {
        childToContainer.set(child, container);
      }
    }
    const out = new Map<string, { setup: ParsedAllureStep[]; teardown: ParsedAllureStep[] }>();
    for (const [child, container] of childToContainer) {
      out.set(child, { setup: container.befores, teardown: container.afters });
    }
    return out;
  }

  private async collectAttachmentRefs(
    parsed: Awaited<ReturnType<typeof parseAllureZip>>,
    scenario: ParsedAllureScenario,
    generationId: string,
    rows: Partial<TestRunReportAttachment>[],
    storage: StorageService,
  ): Promise<void> {
    const visitSteps = (steps: ParsedAllureStep[], path: string[]) => {
      for (const step of steps) {
        const nextPath = [...path, step.name];
        for (const att of step.attachments) {
          rows.push(this.attachmentRow(parsed, scenario.uuid, att.source, att.name, att.type, nextPath.join('\0'), null, generationId, storage));
        }
        visitSteps(step.steps, nextPath);
      }
    };
    visitSteps(scenario.steps, []);
    for (const att of scenario.attachments) {
      rows.push(this.attachmentRow(parsed, scenario.uuid, att.source, att.name, att.type, null, null, generationId, storage));
    }
    for (const container of parsed.containers) {
      if (!container.children.includes(scenario.uuid)) continue;
      const visitFixture = (steps: ParsedAllureStep[], fixtureKind: 'setup' | 'teardown', path: string[]) => {
        for (const step of steps) {
          const nextPath = [...path, step.name];
          for (const att of step.attachments) {
            rows.push(this.attachmentRow(parsed, scenario.uuid, att.source, att.name, att.type, nextPath.join('\0'), fixtureKind, generationId, storage));
          }
          visitFixture(step.steps, fixtureKind, nextPath);
        }
      };
      visitFixture(container.befores, 'setup', []);
      visitFixture(container.afters, 'teardown', []);
    }
  }

  private attachmentRow(
    parsed: Awaited<ReturnType<typeof parseAllureZip>>,
    scenarioUuid: string,
    source: string,
    displayName: string,
    mediaType: string,
    stepPath: string | null,
    fixtureKind: string | null,
    generationId: string,
    storage: StorageService,
  ): Partial<TestRunReportAttachment> {
    const zipPath = this.resolveZipPath(parsed.zipEntries, source);
    const storageKey = `test-run-reports/${generationId}/files/${createHash('sha256').update(`${scenarioUuid}\0${fixtureKind ?? ''}\0${stepPath ?? ''}\0${zipPath}`).digest('hex')}`;
    return {
      generationId,
      scenarioUuid,
      stepPath,
      fixtureKind,
      zipSourcePath: zipPath,
      displayName,
      mediaType,
      size: null,
      storageKey,
    };
  }

  private resolveZipPath(entries: Map<string, { async(type: 'nodebuffer'): Promise<Buffer> }>, source: string): string {
    if (entries.has(source)) return source;
    const match = [...entries.keys()].find((k) => k.endsWith(`/${source}`) || k.endsWith(source));
    if (!match) return source;
    return match;
  }

  private async activeGeneration(executionId: number): Promise<TestRunReportGeneration | null> {
    return this.generationRepo.findOne({
      where: { testRunExecutionId: executionId },
      order: { revision: 'DESC' },
    });
  }

  private async supersedeActiveGenerations(executionId: number): Promise<void> {
    await this.generationRepo
      .createQueryBuilder()
      .update(TestRunReportGeneration)
      .set({ status: 'superseded' })
      .where(`"testRunExecutionId" = :executionId`, { executionId })
      .andWhere(`status IN ('queued', 'processing', 'ready', 'failed')`)
      .execute();
  }

  private async nextRevision(executionId: number): Promise<number> {
    const row = await this.generationRepo
      .createQueryBuilder('g')
      .select('MAX(g.revision)', 'max')
      .where('g.testRunExecutionId = :executionId', { executionId })
      .getRawOne<{ max: string | null }>();
    return (row?.max != null ? Number(row.max) : 0) + 1;
  }

  private storageForKey(key: string): StorageService {
    if (key.startsWith('test-runs/')) return this.defaultStorage;
    return this.qaReportsStorage ?? this.defaultStorage;
  }
}
