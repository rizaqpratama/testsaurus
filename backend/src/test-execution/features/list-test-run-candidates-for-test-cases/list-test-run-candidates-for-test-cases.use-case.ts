import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { TestRunBulkCandidate, TestRunCandidatesForTestCases } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { TestRun } from '../../domain/test-run.entity';

const CANDIDATE_LIMIT = 50;

type MembershipRow = { runId: number | string; testCaseId: number | string };

/**
 * Runs a selection of test cases could be added to: same suite, not a finished
 * manual run, and not already holding every selected case. Each run reports
 * which of the selected cases it already holds.
 */
@Injectable()
export class ListTestRunCandidatesForTestCasesUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    private readonly catalog: ExecutionCatalogFacade,
  ) {}

  async execute(input: { projectId: number; testCaseIds: number[] }): Promise<TestRunCandidatesForTestCases> {
    const ids = [...new Set(input.testCaseIds)];
    const cases = await this.catalog.snapshots(ids);
    const foundIds = new Set(cases.map((testCase) => testCase.id));
    const missingIds = ids.filter((id) => !foundIds.has(id));
    if (missingIds.length) throw new NotFoundException(`Test cases not found: ${missingIds.join(', ')}`);
    if (cases.some((testCase) => testCase.projectId !== input.projectId)) {
      throw new BadRequestException('All test cases must belong to this project');
    }

    const excludedTestCaseIds = cases.filter((testCase) => testCase.isEmbedded).map((testCase) => testCase.id);
    const eligible = cases.filter((testCase) => !testCase.isEmbedded);
    if (!eligible.length) {
      return { testSuiteId: null, eligibleTestCaseIds: [], excludedTestCaseIds, runs: [] };
    }
    const suiteIds = new Set(eligible.map((testCase) => testCase.folder?.testSuiteId ?? null));
    if (suiteIds.has(null) || suiteIds.size > 1) {
      throw new BadRequestException('Selected test cases must belong to one test suite');
    }
    const testSuiteId = [...suiteIds][0] as number;
    const eligibleIds = eligible.map((testCase) => testCase.id).sort((a, b) => a - b);
    const total = eligibleIds.length;

    const runs = await this.runRepo
      .createQueryBuilder('run')
      .where('run.projectId = :projectId', { projectId: input.projectId })
      .andWhere('run.testSuiteId = :testSuiteId', { testSuiteId })
      .andWhere(`NOT (run.executionMode = 'manual' AND run.status = 'completed')`)
      .andWhere(`NOT (run.executionMode = 'manual' AND (
        SELECT COUNT(DISTINCT i."testCaseId") FROM test_run_items i
        WHERE i."testRunExecutionId" = run."currentExecutionId" AND i."testCaseId" IN (:...testCaseIds)) >= :total)`, { testCaseIds: eligibleIds, total })
      .andWhere(`NOT (run.executionMode = 'automated' AND (
        SELECT COUNT(*) FROM test_run_configured_test_cases c
        WHERE c."testRunId" = run.id AND c."testCaseId" IN (:...testCaseIds)) >= :total)`, { testCaseIds: eligibleIds, total })
      .orderBy('run.updatedAt', 'DESC')
      .take(CANDIDATE_LIMIT)
      .getMany();

    const manualRunIds = runs.filter((run) => run.executionMode === 'manual').map((run) => run.id);
    const automatedRunIds = runs.filter((run) => run.executionMode === 'automated').map((run) => run.id);
    const held = new Map<number, number[]>();
    const collect = (rows: MembershipRow[]) => {
      for (const row of rows) {
        const runId = Number(row.runId);
        held.set(runId, [...(held.get(runId) ?? []), Number(row.testCaseId)]);
      }
    };
    if (manualRunIds.length) {
      collect(await this.runRepo.manager.query(
        `SELECT DISTINCT r.id AS "runId", i."testCaseId" AS "testCaseId"
         FROM test_runs r JOIN test_run_items i ON i."testRunExecutionId" = r."currentExecutionId"
         WHERE r.id = ANY($1) AND i."testCaseId" = ANY($2)`,
        [manualRunIds, eligibleIds],
      ));
    }
    if (automatedRunIds.length) {
      collect(await this.runRepo.manager.query(
        `SELECT c."testRunId" AS "runId", c."testCaseId" AS "testCaseId"
         FROM test_run_configured_test_cases c
         WHERE c."testRunId" = ANY($1) AND c."testCaseId" = ANY($2)`,
        [automatedRunIds, eligibleIds],
      ));
    }

    return {
      testSuiteId,
      eligibleTestCaseIds: eligibleIds,
      excludedTestCaseIds,
      runs: runs.map((run): TestRunBulkCandidate => {
        const alreadyInRunTestCaseIds = [...(held.get(run.id) ?? [])].sort((a, b) => a - b);
        return {
          id: run.id,
          name: run.name,
          executionMode: run.executionMode,
          status: run.status,
          updatedAt: run.updatedAt,
          alreadyInRunTestCaseIds,
          alreadyInRunCount: alreadyInRunTestCaseIds.length,
        };
      }),
    };
  }
}
