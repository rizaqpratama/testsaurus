import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { redactRepairText, supportsCaseRepair } from '@testsaurus/shared';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import {
  AutomationRepairReview,
  AutomationRepairExpectation,
} from './automation-repair-review.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import { AutomationRepairsService } from './automation-repairs.service';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRun } from '../test-runs/test-run.entity';
import {
  AutomationRepairContextService,
  caseExpectationContent,
  repairHash,
  boundRepairSources,
} from './automation-repair-context.service';
import {
  RepairReviewDto,
  RepairClarificationDto,
  FollowUpRepairDto,
} from './dto/automation-repair-review.dto';

@Injectable()
export class AutomationRepairReviewService {
  constructor(
    private readonly db: DataSource,
    private readonly repairs: AutomationRepairsService,
    private readonly contexts: AutomationRepairContextService,
  ) {}
  private async locked(
    manager: import('typeorm').EntityManager,
    runId: number,
    jobId: number,
  ) {
    const job = await manager.getRepository(AutomationRepairJob).findOne({
      where: { id: jobId, testRunId: runId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!job) throw new NotFoundException('Repair job not found');
    if (
      ['queued', 'running'].includes(job.status) ||
      ['pending', 'publishing'].includes(job.publicationStatus)
    )
      throw new ConflictException(
        'Wait for the active repair or publication to finish',
      );
    return job;
  }
  private async freshLegacyContext(
    manager: import('typeorm').EntityManager,
    job: AutomationRepairJob,
  ) {
    const run = await manager
      .getRepository(TestRun)
      .findOneBy({ id: job.testRunId });
    const execution = await manager
      .getRepository(TestRunExecution)
      .findOneBy({ id: job.executionId, testRunId: job.testRunId });
    if (!run || !execution)
      throw new BadRequestException(
        'The historical execution is unavailable; start a new investigation',
      );
    return this.contexts.build(
      run,
      execution,
      job.failures,
      `${job.repositoryOwner}/${job.repositoryName}`,
    );
  }
  async review(
    runId: number,
    jobId: number,
    userId: number,
    dto: RepairReviewDto,
  ) {
    if (!dto.explanation.trim())
      throw new BadRequestException('Explain the review decision');
    if (dto.validation !== 'not_run' && !dto.validationNote.trim())
      throw new BadRequestException(
        'Provide the QA validation command or note',
      );
    await this.db.transaction(async (manager) => {
      const job = await this.locked(manager, runId, jobId);
      if (
        job.attemptCount !== dto.attemptNumber ||
        repairHash(job.patchDiff ?? '') !== dto.patchDigest ||
        (job.publicationCommit ?? null) !== (dto.publicationCommit ?? null)
      )
        throw new ConflictException(
          'This proposal changed; refresh before reviewing',
        );
      if (dto.itemIds.some((id) => !job.failures.some((f) => f.itemId === id)))
        throw new BadRequestException('Review cases must belong to this job');
      if (dto.verdict === 'accept' && !job.patchDiff)
        throw new BadRequestException('There is no patch to accept');
      await manager.getRepository(AutomationRepairReview).insert({
        ...dto,
        publicationCommit: dto.publicationCommit ?? null,
        jobId,
        userId,
        explanation: redactRepairText(dto.explanation, 12000),
        validationNote: redactRepairText(dto.validationNote, 4000),
      });
      const reviews = await manager
        .getRepository(AutomationRepairReview)
        .find({ where: { jobId }, order: { id: 'ASC' } });
      const verdicts = new Map<number, string>();
      for (const review of reviews.filter(
        (r) => r.attemptNumber === job.attemptCount,
      ))
        for (const id of review.itemIds) verdicts.set(id, review.verdict);
      for (const id of dto.itemIds) verdicts.set(id, dto.verdict);
      await manager.getRepository(AutomationRepairJob).update(jobId, {
        publicationBlocked:
          reviews.some((r) => r.verdict === 'product_defect') ||
          [...verdicts.values()].some((v) => v !== 'accept'),
      });
      await manager.getRepository(AutomationRepairJobEvent).insert({
        jobId,
        phase: 'finished',
        message: `QA review recorded: ${dto.verdict}. Test validation is separate.`,
      });
    });
    return this.repairs.getForRun(runId, jobId);
  }
  async clarify(
    runId: number,
    jobId: number,
    userId: number,
    dto: RepairClarificationDto,
  ) {
    if (!dto.expectedBehavior.trim() || !dto.basis.trim())
      throw new BadRequestException(
        'Provide the expected behavior and its basis',
      );
    await this.db.transaction(async (manager) => {
      const job = await this.locked(manager, runId, jobId);
      if (job.attemptCount !== dto.attemptNumber)
        throw new ConflictException(
          'The attempt changed; refresh before clarifying',
        );
      if (!job.decisionContext)
        job.decisionContext = await this.freshLegacyContext(manager, job);
      const content = redactRepairText(
        `${dto.expectedBehavior}\nBasis: ${dto.basis}`,
        16000,
      );
      for (const itemId of dto.itemIds) {
        const f = job.failures.find((f) => f.itemId === itemId);
        if (!f)
          throw new BadRequestException(
            'Clarification case is not in this job',
          );
        const entry = manager
          .getRepository(AutomationRepairExpectation)
          .create({
            projectId: job.projectId,
            testRunId: runId,
            jobId,
            userId,
            repository: `${job.repositoryOwner}/${job.repositoryName}`,
            refId: f.refId,
            contextRevision: job.decisionContext.context?.revision ?? 'none',
            caseHash: repairHash(caseExpectationContent(f)),
            reusable: dto.saveForReuse,
            source: {
              id: 'pending',
              kind: 'clarification',
              itemIds: [itemId],
              title: `QA clarification for ${f.refId}`,
              content,
              contentHash: repairHash(content),
              recordedAt: new Date().toISOString(),
            },
          });
        const saved = await manager
          .getRepository(AutomationRepairExpectation)
          .save(entry);
        saved.source.id = `clarification:${saved.id}`;
        await manager
          .getRepository(AutomationRepairExpectation)
          .update(saved.id, { source: saved.source });
        job.decisionContext.sources.push(saved.source);
      }
      await manager.getRepository(AutomationRepairJob).update(jobId, {
        decisionContext: boundRepairSources(job.decisionContext),
      });
    });
    return this.repairs.getForRun(runId, jobId);
  }
  async revise(runId: number, jobId: number, reviewId: number) {
    await this.db.transaction(async (manager) => {
      const job = await this.locked(manager, runId, jobId);
      const run = await manager.getRepository(TestRun).findOneBy({ id: runId });
      if (!run?.repairAgentEnabled)
        throw new BadRequestException('Enable repair agent before revising');
      const review = await manager
        .getRepository(AutomationRepairReview)
        .findOne({ where: { jobId }, order: { id: 'DESC' } });
      if (
        !review ||
        review.id !== reviewId ||
        !['request_changes', 'need_evidence'].includes(review.verdict) ||
        review.attemptNumber !== job.attemptCount ||
        review.patchDigest !== repairHash(job.patchDiff ?? '') || (review.publicationCommit ?? null) !== (job.publicationCommit ?? null)
      )
        throw new ConflictException(
          'Use the latest change request for this proposal',
        );
      const allReviews = await manager
        .getRepository(AutomationRepairReview)
        .find({
          where: { jobId },
          order: { id: 'ASC' },
        });
      const currentReviews = allReviews.filter(r => r.attemptNumber === job.attemptCount);
      const byCase = new Map<number, AutomationRepairReview>();
      for (const r of currentReviews)
        for (const id of r.itemIds) byCase.set(id, r);
      if (allReviews.some((r) => r.verdict === 'product_defect'))
        throw new BadRequestException(
          'Resolve the active product-defect verdict before requesting an automation revision',
        );
      const feedback = JSON.stringify(
        [...new Set(byCase.values())].map((r) => ({
          itemIds: r.itemIds,
          verdict: r.verdict,
          explanation: r.explanation,
        })),
      );
      if (feedback.length > 30000)
        throw new BadRequestException(
          'Consolidate QA feedback before requesting a revision',
        );
      if (!job.decisionContext)
        job.decisionContext = await this.freshLegacyContext(manager, job);
      const limitations = await this.contexts.check(
        run.repairContext,
        job.projectId,
        `${job.repositoryOwner}/${job.repositoryName}`,
      );
      if (
        (run.repairContext?.revision ?? 'none') !==
        (job.decisionContext.context?.revision ?? 'none')
      ) {
        job.decisionContext = {
          ...job.decisionContext,
          context: run.repairContext,
          limitations: [],
          sources: [
            ...job.decisionContext.sources.filter((s) => s.kind === 'case'),
            ...(run.repairContext?.sources ?? []).map((s) => ({
              ...s,
              itemIds: job.failures.map((f) => f.itemId),
            })),
          ],
        };
      }
      if (limitations.length)
        throw new BadRequestException(limitations.join(' '));
      if (!job.pullRequestUrl && job.publicationCommit)
        throw new ConflictException(
          'Resolve the incomplete GitHub publication before revising its branch',
        );
      if (job.pullRequestUrl && !job.publicationCommit)
        throw new ConflictException('The published head is not recorded');
      await manager.getRepository(AutomationRepairJob).update(jobId, {
        decisionContext: boundRepairSources({
          ...job.decisionContext,
          limitations: [],
        }),
        revision: {
          reviewId,
          previousAttemptNumber: job.attemptCount,
          previousPatch: job.patchDiff ?? '',
          expectedHead: job.publicationCommit,
          feedback,
        },
        status: 'queued',
        phase: 'queued',
        recoveryCount: 0,
        triage: null,
        result: null,
        patchDiff: null,
        diagnosis: null,
        errorMessage: null,
        finishedAt: null,
        publicationStatus: 'off',
        publicationBlocked: false,
        statusMessage:
          'QA requested a revision; read-only triage will reassess the expectation first',
      });
      await manager.getRepository(AutomationRepairJobEvent).insert({
        jobId,
        phase: 'queued',
        message:
          'Explicit QA revision queued; previous proposal and reviews retained',
      });
    });
    return this.repairs.getForRun(runId, jobId);
  }
  async followUp(
    runId: number,
    jobId: number,
    userId: number,
    dto: FollowUpRepairDto,
  ) {
    const parent = await this.db
      .getRepository(AutomationRepairJob)
      .findOneBy({ id: jobId, testRunId: runId });
    if (
      !parent ||
      ['queued', 'running'].includes(parent.status) ||
      ['pending', 'publishing'].includes(parent.publicationStatus)
    )
      throw new ConflictException('Select cases from a finished investigation');
    if (
      !dto.itemIds.every((id) =>
        parent.triage?.cases?.some(
          (c) => c.itemId === id && supportsCaseRepair(c),
        ),
      )
    )
      throw new BadRequestException(
        'Select cases with a supported repair recommendation',
      );
    const verdicts = new Map<number, string>();
    const reviews = await this.db.getRepository(AutomationRepairReview).find({
      where: { jobId },
      order: { id: 'ASC' },
    });
    for (const review of reviews)
      for (const id of review.itemIds)
        if (
          review.verdict === 'product_defect' ||
          verdicts.get(id) !== 'product_defect'
        )
          verdicts.set(id, review.verdict);
    if (dto.itemIds.some((id) => verdicts.get(id) === 'product_defect'))
      throw new BadRequestException(
        'Resolve the selected cases’ product-defect verdict before requesting another automation investigation',
      );
    return this.repairs.createForExecution(
      runId,
      userId,
      {
        executionId: parent.executionId,
        itemIds: dto.itemIds,
        sourceMode: parent.sourceMode,
        baseBranch: parent.sourceBranch ?? undefined,
      },
      jobId,
    );
  }
}
