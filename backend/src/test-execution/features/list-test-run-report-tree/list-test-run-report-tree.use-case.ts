import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  toReportOutcome,
  type AllureReportOutcome,
  TestRunReportTreeNode,
  TestRunReportTreeResponse,
  TestRunReportTreeView,
} from '@testsaurus/shared';
import { TestRunReportScenario } from '../../domain/test-run-report-scenario.entity';
import {
  buildScenarioTree,
  emptyStatusCounts,
  incrementOutcome,
  labelPath,
} from '../../domain/report-presenters';
import { TestRunReportLifecycle } from '../../domain/test-run-report-lifecycle';

/** A caller can ask for a slice. The report page omits limit and gets the whole tree. */
const MAX_TREE_PAGE = 500;

export type TestRunReportTreeFilter = {
  q?: string;
  outcome?: AllureReportOutcome;
  tag?: string;
  sort?: 'name' | 'outcome' | 'duration';
  offset?: number;
  limit?: number;
};

@Injectable()
export class ListTestRunReportTreeUseCase {
  constructor(
    @InjectRepository(TestRunReportScenario)
    private readonly scenarioRepo: Repository<TestRunReportScenario>,
    private readonly lifecycle: TestRunReportLifecycle,
  ) {}

  async execute(input: { projectId: number; runId: number; build: number; view: TestRunReportTreeView; query: TestRunReportTreeFilter }): Promise<TestRunReportTreeResponse> {
    const { projectId, runId, build, view, query } = input;
    const execution = await this.lifecycle.resolveExecution(projectId, runId, build);
    const generation = await this.lifecycle.activeGeneration(execution.id);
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
}
