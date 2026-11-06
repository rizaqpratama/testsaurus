import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { toReportOutcome, TestRunReportOverview } from '@testsaurus/shared';
import { TestRunReportScenario } from '../../domain/test-run-report-scenario.entity';
import {
  buildOverviewGroups,
  buildOverviewShell,
  emptyStatusCounts,
  incrementOutcome,
  sanitizeDiagnostic,
} from '../../domain/report-presenters';
import { TestRunReportLifecycle } from '../../domain/test-run-report-lifecycle';

@Injectable()
export class GetTestRunReportOverviewUseCase {
  constructor(
    @InjectRepository(TestRunReportScenario)
    private readonly scenarioRepo: Repository<TestRunReportScenario>,
    private readonly lifecycle: TestRunReportLifecycle,
  ) {}

  async execute(input: { projectId: number; runId: number; build: number }): Promise<TestRunReportOverview> {
    const { projectId, runId, build } = input;
    const execution = await this.lifecycle.resolveExecution(projectId, runId, build);
    let generation = await this.lifecycle.activeGeneration(execution.id);
    if (!generation || generation.status === 'superseded') {
      await this.lifecycle.scheduleRetainedIngest(execution.id);
      generation = await this.lifecycle.activeGeneration(execution.id);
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
}
