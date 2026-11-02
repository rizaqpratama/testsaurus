import { ConflictException } from '@nestjs/common';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { GithubTestRunDispatchExecutor } from './github-test-run-dispatch.executor';

describe('GithubTestRunDispatchExecutor', () => {
  let runRepo: { findOne: ReturnType<typeof vi.fn> };
  let executionRepo: { count: ReturnType<typeof vi.fn> };
  let testRunsService: { dispatchToGithub: ReturnType<typeof vi.fn> };
  let usersService: { findActorById: ReturnType<typeof vi.fn> };
  let executor: GithubTestRunDispatchExecutor;

  const context = {
    scheduleId: 'schedule-1',
    executionId: 'execution-1',
    attempt: 1,
    logger: { log: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), verbose: vi.fn() } as never,
  };

  beforeEach(() => {
    runRepo = { findOne: vi.fn() };
    executionRepo = { count: vi.fn() };
    testRunsService = { dispatchToGithub: vi.fn() };
    usersService = { findActorById: vi.fn() };
    executor = new GithubTestRunDispatchExecutor(
      runRepo as never,
      executionRepo as never,
      testRunsService as never,
      usersService as never,
    );
  });

  it('skips when a build is already in flight', async () => {
    runRepo.findOne.mockResolvedValue({ id: 5, projectId: 1, executionMode: 'automated' });
    executionRepo.count.mockResolvedValue(1);

    const result = await executor.execute(
      { projectId: 1, testRunId: 5, actorUserId: 9 },
      context,
    );

    expect(result).toEqual({
      skipped: true,
      reason: 'overlapping_in_flight',
      testRunId: 5,
      projectId: 1,
    });
    expect(testRunsService.dispatchToGithub).not.toHaveBeenCalled();
  });

  it('dispatches with the schedule owner and scheduled trigger', async () => {
    runRepo.findOne.mockResolvedValue({ id: 5, projectId: 1, executionMode: 'automated' });
    executionRepo.count.mockResolvedValue(0);
    usersService.findActorById.mockResolvedValue({ id: 9, sub: 'auth0|owner' });
    testRunsService.dispatchToGithub.mockResolvedValue({
      currentExecution: { executionIndex: 4 },
    });

    const result = await executor.execute(
      { projectId: 1, testRunId: 5, actorUserId: 9 },
      context,
    );

    expect(testRunsService.dispatchToGithub).toHaveBeenCalledWith(
      5,
      { id: 9, sub: 'auth0|owner' },
      { trigger: 'scheduled' },
    );
    expect(result).toEqual({
      skipped: false,
      reason: 'dispatched',
      testRunId: 5,
      projectId: 1,
      executionIndex: 4,
    });
  });

  it('treats a lost dispatch race as an overlapping skip', async () => {
    runRepo.findOne.mockResolvedValue({ id: 5, projectId: 1, executionMode: 'automated' });
    executionRepo.count.mockResolvedValue(0);
    usersService.findActorById.mockResolvedValue({ id: 9, sub: 'auth0|owner' });
    testRunsService.dispatchToGithub.mockRejectedValue(
      new ConflictException('A GitHub build is already active for this test run'),
    );

    const result = await executor.execute(
      { projectId: 1, testRunId: 5, actorUserId: 9 },
      context,
    );

    expect(result).toEqual({
      skipped: true,
      reason: 'overlapping_in_flight',
      testRunId: 5,
      projectId: 1,
    });
  });

  it('rejects non-automated runs', async () => {
    runRepo.findOne.mockResolvedValue({ id: 5, projectId: 1, executionMode: 'manual' });

    await expect(
      executor.execute({ projectId: 1, testRunId: 5, actorUserId: 9 }, context),
    ).rejects.toThrow('not automated');
  });
});
