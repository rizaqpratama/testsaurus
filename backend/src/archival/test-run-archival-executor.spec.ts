import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { TestRunArchivalExecutor } from './test-run-archival.executor';

function makeQueryBuilder() {
  return {
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    getRawMany: vi.fn(),
  };
}

describe('TestRunArchivalExecutor', () => {
  let policyRepo: { findOne: ReturnType<typeof vi.fn> };
  let runRepo: { createQueryBuilder: ReturnType<typeof vi.fn> };
  let testRunsService: { remove: ReturnType<typeof vi.fn> };
  let executor: TestRunArchivalExecutor;
  let qb: ReturnType<typeof makeQueryBuilder>;

  beforeEach(() => {
    qb = makeQueryBuilder();
    policyRepo = {
      findOne: vi.fn(),
    };
    runRepo = {
      createQueryBuilder: vi.fn(() => qb),
    };
    testRunsService = {
      remove: vi.fn(),
    };

    executor = new TestRunArchivalExecutor(policyRepo as never, runRepo as never, testRunsService as never);
  });

  it('builds the expected AND filter set and records execution counts', async () => {
    policyRepo.findOne.mockResolvedValue({
      id: 'policy-1',
      projectId: 9,
      olderThanDays: 30,
      statusMode: 'in',
      statuses: ['completed', 'failed'],
      nameMode: 'matches',
      namePattern: 'nightly',
      executionMode: 'manual',
    });
    qb.getRawMany
      .mockResolvedValueOnce([{ run_id: 10 }, { run_id: 11 }])
      .mockResolvedValueOnce([]);

    const result = await executor.execute(
      { policyId: 'policy-1', projectId: 9 },
      {
        scheduleId: 'schedule-1',
        executionId: 'execution-1',
        attempt: 1,
        logger: { log: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), verbose: vi.fn() } as never,
      },
    );

    expect(qb.where).toHaveBeenCalledWith('run.projectId = :projectId', { projectId: 9 });
    expect(qb.andWhere).toHaveBeenCalledWith('run.createdAt < :cutoff', expect.objectContaining({ cutoff: expect.any(Date) }));
    expect(qb.andWhere).toHaveBeenCalledWith('run.status IN (:...statuses)', { statuses: ['completed', 'failed'] });
    expect(qb.andWhere).toHaveBeenCalledWith('run.name ~* :namePattern', { namePattern: 'nightly' });
    expect(qb.andWhere).toHaveBeenCalledWith('run.executionMode = :executionMode', { executionMode: 'manual' });
    expect(testRunsService.remove).toHaveBeenNthCalledWith(1, 10);
    expect(testRunsService.remove).toHaveBeenNthCalledWith(2, 11);
    expect(result).toEqual({
      matchedCount: 2,
      deletedCount: 2,
      skippedCount: 0,
      policyId: 'policy-1',
      projectId: 9,
    });
  });

  it('respects not_in status mode and not_matches name mode', async () => {
    policyRepo.findOne.mockResolvedValue({
      id: 'policy-2',
      projectId: 7,
      olderThanDays: 14,
      statusMode: 'not_in',
      statuses: ['running'],
      nameMode: 'not_matches',
      namePattern: 'keep',
      executionMode: null,
    });
    qb.getRawMany.mockResolvedValueOnce([]);

    await executor.execute(
      { policyId: 'policy-2', projectId: 7 },
      {
        scheduleId: 'schedule-2',
        executionId: 'execution-2',
        attempt: 1,
        logger: { log: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), verbose: vi.fn() } as never,
      },
    );

    expect(qb.andWhere).toHaveBeenCalledWith('run.status NOT IN (:...statuses)', { statuses: ['running'] });
    expect(qb.andWhere).toHaveBeenCalledWith('NOT (run.name ~* :namePattern)', { namePattern: 'keep' });
  });

  it('counts missing runs as skipped when removal races with another delete', async () => {
    policyRepo.findOne.mockResolvedValue({
      id: 'policy-3',
      projectId: 5,
      olderThanDays: 60,
      statusMode: null,
      statuses: [],
      nameMode: null,
      namePattern: null,
      executionMode: null,
    });
    qb.getRawMany
      .mockResolvedValueOnce([{ run_id: 10 }, { run_id: 11 }])
      .mockResolvedValueOnce([]);
    testRunsService.remove.mockRejectedValueOnce(new NotFoundException('gone')).mockResolvedValueOnce(undefined);

    const result = await executor.execute(
      { policyId: 'policy-3', projectId: 5 },
      {
        scheduleId: 'schedule-3',
        executionId: 'execution-3',
        attempt: 1,
        logger: { log: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), verbose: vi.fn() } as never,
      },
    );

    expect(result.skippedCount).toBe(1);
    expect(result.deletedCount).toBe(1);
  });
});
