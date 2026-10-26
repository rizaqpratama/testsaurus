import { TestRunIngest } from './test-run-ingest.entity';
import { Injectable, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource, In, IsNull, MoreThan } from 'typeorm';
import { TestRunAttempt } from './test-run-attempt.entity';
import { TestRun } from './test-run.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunItem } from './test-run-item.entity';
import type { TestRunIngestDiagnostics } from '@testsaurus/shared';

export const ATTEMPT_RESULT_FIELDS = ['executionStatus', 'stepStatuses', 'notes', 'duration', 'errorLog', 'errorStack', 'retryCount'] as const;
export function snapshotAttemptItem(item: TestRunItem): Record<string, unknown> {
  return { itemId: item.id, tcRefId: item.tcRefId, ...Object.fromEntries(ATTEMPT_RESULT_FIELDS.map((key) => [key, item[key]])) };
}

@Injectable()
export class TestRunAttemptsService {
  constructor(private readonly db: DataSource) {}

  async list(runId: number, executionId: number): Promise<TestRunAttempt[]> {
    return this.db.getRepository(TestRunAttempt).find({ where: { testRunId: runId, testRunExecutionId: executionId }, order: { attemptNumber: 'ASC' } });
  }

  async reserve(runId: number, executionId: number, kind: 'initial' | 'rerun', yaml: string, refs: string[], revision: string | null): Promise<TestRunAttempt> {
    return this.db.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      if (!run || run.currentExecutionId !== executionId) throw new BadRequestException('Only the current build can be retried');
      const previous = await em.find(TestRunAttempt, { where: { testRunExecutionId: executionId }, order: { attemptNumber: 'ASC' } });
      if (previous.some((a) => ['reserved', 'pending'].includes(a.status))) throw new ConflictException('A build attempt is already active');
      const execution = await em.findOneByOrFail(TestRunExecution, { id: executionId });
      const items = await em.find(TestRunItem, { where: { testRunExecutionId: executionId } });
      if (kind === 'rerun') {
        if (!['completed', 'failed', 'partial', 'timed_out'].includes(execution.status)) throw new BadRequestException('Build must finish before retrying failures');
        const current = items.filter((item) => item.tcRefId && ['failed', 'error'].includes(item.executionStatus)).map((item) => item.tcRefId!);
        if (!refs.length || current.length !== refs.length || current.some((ref) => !refs.includes(ref))) throw new ConflictException('Failed scenarios changed; refresh before rerunning');
      }
      // Legacy outcomes/evidence are retained as a baseline, never fabricated raw reports.
      if (!previous.length && kind === 'rerun') {
        const baseline = await em.save(TestRunAttempt, em.create(TestRunAttempt, {
          testRunId: runId, testRunExecutionId: executionId, attemptNumber: 0, kind: 'initial', status: 'completed',
          selectedRefs: items.flatMap((item) => item.tcRefId ? [item.tcRefId] : []),
          results: items.filter((item) => item.tcRefId).map(snapshotAttemptItem), jobPlanYaml: execution.jobPlanYaml,
          sourceRevision: execution.commit, githubRunId: execution.githubRunId, githubWorkflowUrl: execution.githubWorkflowUrl,
          diagnostics: execution.ingestDiagnostics, finishedAt: execution.finishedAt,
        }));
        await em.update(TestRunItem, { testRunExecutionId: executionId }, { effectiveAttemptId: baseline.id });
        await em.update(TestRunArtifact, { testRunItemId: In(items.map((item) => item.id)), executionAttemptId: IsNull() }, { executionAttemptId: baseline.id });
        previous.push(baseline);
      }
      return em.save(TestRunAttempt, em.create(TestRunAttempt, {
        testRunId: runId, testRunExecutionId: executionId, attemptNumber: previous.length ? previous[previous.length - 1].attemptNumber + 1 : 0,
        kind, status: 'reserved', selectedRefs: refs, jobPlanYaml: yaml, sourceRevision: revision, results: [],
      }));
    });
  }

  async markDispatch(id: string, status: 'pending' | 'rejected'): Promise<void> {
    await this.db.getRepository(TestRunAttempt).update({ id, status: 'reserved' }, { status });
  }

  async bindGithub(runId: number, executionId: number, id: string, githubRunId: string, githubWorkflowUrl: string | null): Promise<void> {
    await this.db.transaction(async (em) => {
      await em.findOneOrFail(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      const attempt = await em.findOneByOrFail(TestRunAttempt, { id, testRunId: runId, testRunExecutionId: executionId });
      if (attempt.githubRunId && attempt.githubRunId !== githubRunId) throw new ConflictException('Attempt already bound to another GitHub run');
      attempt.githubRunId = githubRunId;
      attempt.githubWorkflowUrl = githubWorkflowUrl;
      await em.save(TestRunAttempt, attempt);
      if (attempt.kind === 'initial') {
        await em.update(TestRunExecution, { id: executionId, status: 'pending' }, { githubRunId, githubWorkflowUrl });
        await em.update(TestRun, { id: runId, currentExecutionId: executionId, status: 'pending' }, { githubRunId, githubWorkflowUrl });
      }
    });
  }

  async get(runId: number, executionId: number, id: string): Promise<TestRunAttempt> {
    const attempt = await this.db.getRepository(TestRunAttempt).findOneBy({ id, testRunId: runId, testRunExecutionId: executionId });
    if (!attempt) throw new NotFoundException('Build attempt not found');
    return attempt;
  }

  /** Workflow finalizer: close an attempt with no callback without erasing existing outcomes. */
  async interrupt(runId: number, executionId: number, id: string): Promise<void> {
    await this.db.transaction(async (em) => {
      await em.findOneOrFail(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      const attempt = await em.findOne(TestRunAttempt, { where: { id, testRunId: runId, testRunExecutionId: executionId }, lock: { mode: 'pessimistic_write' } });
      if (!attempt) throw new NotFoundException('Build attempt not found');
      if (attempt.sourceDigest && !attempt.cumulativeReports) {
        attempt.reportError = 'Cumulative reports were not published. Retry report generation for this attempt; test results are preserved.';
        await em.save(TestRunAttempt, attempt);
      }
      if (!['pending', 'reserved'].includes(attempt.status)) return;
      attempt.status = 'incomplete';
      attempt.finishedAt = new Date();
      attempt.diagnostics = { driftedRefs: attempt.selectedRefs.map((ref) => `${ref}: attempt interrupted before results arrived; previous outcome retained`), unattributedResults: [] };
      await em.save(TestRunAttempt, attempt);
      const execution = await em.findOneByOrFail(TestRunExecution, { id: executionId, testRunId: runId });
      execution.status = 'failed';
      execution.finishedAt = new Date();
      execution.ingestDiagnostics = {
        driftedRefs: [...(execution.ingestDiagnostics?.driftedRefs ?? []), ...attempt.diagnostics.driftedRefs],
        unattributedResults: execution.ingestDiagnostics?.unattributedResults ?? [],
      };
      await em.save(TestRunExecution, execution);
      await em.update(TestRun, { id: runId, currentExecutionId: executionId }, { status: 'failed', finishedAt: execution.finishedAt });
    });
  }

  /** Run under the same execution lock used to reserve attempts. A finalized digest is immutable. */
  async complete<R extends { tcRefId?: string; status: string }>(
    id: string, runId: number, executionId: number, digest: string,
    results: R[],
    provenance: { githubRunId?: string; githubWorkflowUrl?: string; commitSha?: string; qaReportsArtifact?: string },
    apply: (item: TestRunItem, result: R) => void,
    summarize: (items: TestRunItem[]) => { byExecutionStatus: Record<string, number> },
  ): Promise<{ attempt: TestRunAttempt; applied: boolean }> {
    if (!provenance.qaReportsArtifact) throw new BadRequestException('Attempt results require a stored raw report bundle');
    return this.db.transaction(async (em) => {
      await em.findOneOrFail(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      const attempt = await em.findOne(TestRunAttempt, { where: { id, testRunId: runId, testRunExecutionId: executionId }, lock: { mode: 'pessimistic_write' } });
      if (!attempt) throw new NotFoundException('Build attempt not found');
      if (attempt.sourceDigest) {
        if (attempt.sourceDigest !== digest) throw new ConflictException('Attempt already finalized with a different report');
        return { attempt, applied: false };
      }
      if (!['pending', 'reserved', 'incomplete'].includes(attempt.status)) throw new ConflictException('Attempt cannot accept results');
      if (await em.count(TestRunAttempt, { where: { testRunExecutionId: executionId, attemptNumber: MoreThan(attempt.attemptNumber) } })) throw new ConflictException('A newer attempt owns this build');
      if (attempt.githubRunId && attempt.githubRunId !== provenance.githubRunId) throw new ConflictException('GitHub run does not own this attempt');
      if (attempt.sourceRevision && attempt.sourceRevision !== provenance.commitSha) throw new ConflictException('Source revision differs from the build');
      const execution = await em.findOneByOrFail(TestRunExecution, { id: executionId, testRunId: runId });
      const items = await em.find(TestRunItem, { where: { testRunExecutionId: executionId } });
      const selected = items.filter((item) => item.tcRefId && attempt.selectedRefs.includes(item.tcRefId));
      const diagnostics: TestRunIngestDiagnostics = { driftedRefs: [], unattributedResults: [] };
      const counts = new Map<string, number>();
      results.forEach((result) => result.tcRefId && counts.set(result.tcRefId, (counts.get(result.tcRefId) ?? 0) + 1));
      const accepted: TestRunItem[] = [];
      for (const result of results) {
        const item = selected.find((entry) => entry.tcRefId === result.tcRefId);
        if (!item || counts.get(result.tcRefId!) !== 1) {
          diagnostics.driftedRefs.push(`${result.tcRefId ?? 'Unknown'}: unexpected or duplicate attempt result`);
          diagnostics.unattributedResults.push({ tcRefId: result.tcRefId ?? null, title: null, status: result.status as TestRunIngestDiagnostics['unattributedResults'][number]['status'], reason: 'attempt_selection_mismatch' });
          continue;
        }
        apply(item, result);
        item.effectiveAttemptId = id;
        accepted.push(item);
      }
      const missing = selected.filter((item) => !accepted.includes(item));
      missing.forEach((item) => diagnostics.driftedRefs.push(`${item.tcRefId}: missing rerun result; previous outcome retained`));
      if (accepted.length) await em.save(TestRunItem, accepted);
      // Preserve unresolved evidence outside the subset updated by this attempt.
      const acceptedRefs = new Set(accepted.map((item) => item.tcRefId));
      const old = execution.ingestDiagnostics;
      execution.ingestDiagnostics = {
        driftedRefs: [...(old?.driftedRefs ?? []).filter((line) => ![...acceptedRefs].some((ref) => line.startsWith(`${ref}:`) || line.startsWith(`${ref} ->`))), ...diagnostics.driftedRefs],
        unattributedResults: [...(old?.unattributedResults ?? []).filter((entry) => !acceptedRefs.has(entry.tcRefId)), ...diagnostics.unattributedResults],
      };
      const summary = summarize(items);
      const parents = items.filter((item) => !item.tcRefId);
      if (parents.length) await em.save(TestRunItem, parents);
      const failed = (summary.byExecutionStatus.failed ?? 0) + (summary.byExecutionStatus.error ?? 0);
      execution.status = failed || execution.ingestDiagnostics.driftedRefs.length || execution.ingestDiagnostics.unattributedResults.length ? 'failed' : 'completed';
      execution.finishedAt = new Date();
      execution.callbackReceivedAt = new Date();
      if (attempt.kind === 'initial') {
        execution.commit = provenance.commitSha ?? execution.commit;
        execution.githubRunId = provenance.githubRunId ?? execution.githubRunId;
        execution.githubWorkflowUrl = provenance.githubWorkflowUrl ?? execution.githubWorkflowUrl;
      }
      await em.save(TestRunExecution, execution);
      await em.update(TestRun, { id: runId, currentExecutionId: executionId }, {
        status: execution.status, finishedAt: execution.finishedAt, callbackReceivedAt: execution.callbackReceivedAt,
      });
      Object.assign(attempt, {
        sourceDigest: digest, rawArtifact: provenance.qaReportsArtifact ?? null,
        sourceRevision: provenance.commitSha ?? attempt.sourceRevision,
        githubRunId: provenance.githubRunId ?? null, githubWorkflowUrl: provenance.githubWorkflowUrl ?? null,
        results: accepted.map(snapshotAttemptItem), diagnostics, finishedAt: new Date(),
        status: missing.length || diagnostics.unattributedResults.length ? 'incomplete' : 'completed',
      });
      const saved = await em.save(TestRunAttempt, attempt);
      await em.save(TestRunIngest, em.create(TestRunIngest, {
        idempotencyKey: `attempt:${id}:${digest}`, testRunId: runId, testRunExecutionId: executionId,
        executionAttemptId: id, diagnostics, driftedRefs: diagnostics.driftedRefs,
      }));
      return { attempt: saved, applied: true };
    });
  }
}
