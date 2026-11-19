import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { TestRunReportPollStatus } from '@testsaurus/shared';
import { QA_REPORTS_STORAGE } from '../../platform/public/storage.tokens';
import { StorageService } from '../../platform/public/storage.service';
import { TestRun } from './test-run.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestRunReportAttachment } from './test-run-report-attachment.entity';
import { TestRunReportGeneration } from './test-run-report-generation.entity';
import { TestRunReportSource } from './test-run-report-source.entity';
import { emptyStatusCounts, sanitizeDiagnostic, toPollStatus } from './report-presenters';

export type ScheduleReportIngestParams = {
  testRunExecutionId: number;
  testRunIngestId: number | null;
  sourceDigest: string;
  githubRunAttempt: number | null;
  storageKey: string;
  zipBuffer?: Buffer;
};

/** Schedules, tracks and cleans up Allure report generations for test run executions. */
@Injectable()
export class TestRunReportLifecycle {
  private readonly logger = new Logger(TestRunReportLifecycle.name);

  constructor(
    @InjectRepository(TestRunReportSource)
    private readonly sourceRepo: Repository<TestRunReportSource>,
    @InjectRepository(TestRunReportGeneration)
    private readonly generationRepo: Repository<TestRunReportGeneration>,
    @InjectRepository(TestRunReportAttachment)
    private readonly attachmentRepo: Repository<TestRunReportAttachment>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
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

  async queueGeneration(executionId: number, sourceId: string): Promise<void> {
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

  async activeGeneration(executionId: number): Promise<TestRunReportGeneration | null> {
    return this.generationRepo.findOne({
      where: { testRunExecutionId: executionId },
      order: { revision: 'DESC' },
    });
  }

  async supersedeActiveGenerations(executionId: number): Promise<void> {
    await this.generationRepo
      .createQueryBuilder()
      .update(TestRunReportGeneration)
      .set({ status: 'superseded' })
      .where(`"testRunExecutionId" = :executionId`, { executionId })
      .andWhere(`status IN ('queued', 'processing', 'ready', 'failed')`)
      .execute();
  }

  async nextRevision(executionId: number): Promise<number> {
    const row = await this.generationRepo
      .createQueryBuilder('g')
      .select('MAX(g.revision)', 'max')
      .where('g.testRunExecutionId = :executionId', { executionId })
      .getRawOne<{ max: string | null }>();
    return (row?.max != null ? Number(row.max) : 0) + 1;
  }

  storageForKey(key: string): StorageService {
    if (key.startsWith('test-runs/')) return this.defaultStorage;
    return this.qaReportsStorage ?? this.defaultStorage;
  }
}
