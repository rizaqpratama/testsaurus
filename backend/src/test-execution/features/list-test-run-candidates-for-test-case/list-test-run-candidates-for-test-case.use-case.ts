import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { TestRunCandidate } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { TestRun } from '../../domain/test-run.entity';

const CANDIDATE_LIMIT = 50;

/** Runs a test case could be added to: same suite, not already holding it, not a finished manual run. */
@Injectable()
export class ListTestRunCandidatesForTestCaseUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    private readonly catalog: ExecutionCatalogFacade,
  ) {}

  async execute(input: { testCaseId: number }): Promise<TestRunCandidate[]> {
    const [testCase] = await this.catalog.snapshots([input.testCaseId]);
    if (!testCase) throw new NotFoundException(`Test case #${input.testCaseId} not found`);
    const testSuiteId = testCase.folder?.testSuiteId;
    if (testCase.isEmbedded || testSuiteId == null) return [];

    const runs = await this.runRepo
      .createQueryBuilder('run')
      .where('run.projectId = :projectId', { projectId: testCase.projectId })
      .andWhere('run.testSuiteId = :testSuiteId', { testSuiteId })
      .andWhere(`NOT (run.executionMode = 'manual' AND run.status = 'completed')`)
      .andWhere(`NOT (run.executionMode = 'manual' AND EXISTS (
        SELECT 1 FROM test_run_items i
        WHERE i."testRunExecutionId" = run."currentExecutionId" AND i."testCaseId" = :testCaseId))`, { testCaseId: testCase.id })
      .andWhere(`NOT (run.executionMode = 'automated' AND EXISTS (
        SELECT 1 FROM test_run_configured_test_cases c
        WHERE c."testRunId" = run.id AND c."testCaseId" = :testCaseId))`, { testCaseId: testCase.id })
      .orderBy('run.updatedAt', 'DESC')
      .take(CANDIDATE_LIMIT)
      .getMany();
    return runs.map((run) => ({
      id: run.id,
      name: run.name,
      executionMode: run.executionMode,
      status: run.status,
      updatedAt: run.updatedAt,
    }));
  }
}
