import { describe, expect, it, beforeEach, vi } from 'vitest';
import { ScheduleRunnerService } from './schedule-runner.service';
import { PartialTaskFailureError } from '../platform/public/partial-task-failure.error';

describe('ScheduleRunnerService', () => {
  let scheduleRepo: { update: ReturnType<typeof vi.fn> };
  let executionRepo: { create: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> };
  let taskRegistry: { get: ReturnType<typeof vi.fn> };
  let service: ScheduleRunnerService;

  beforeEach(() => {
    scheduleRepo = {
      update: vi.fn(),
    };
    executionRepo = {
      create: vi.fn((value) => ({ id: 'execution-1', ...value })),
      save: vi.fn(async (value) => value),
    };
    taskRegistry = {
      get: vi.fn(),
    };

    service = new ScheduleRunnerService(scheduleRepo as never, executionRepo as never, taskRegistry as never);
  });

  it('persists executor result payloads on successful executions', async () => {
    taskRegistry.get.mockReturnValue({
      execute: vi.fn().mockResolvedValue({
        matchedCount: 3,
        deletedCount: 2,
        skippedCount: 1,
        policyId: 'policy-1',
        projectId: 10,
      }),
    });

    const execution = await service.run({
      id: 'schedule-1',
      jobType: 'test-run-archival',
      payload: { policyId: 'policy-1', projectId: 10 },
      executionCount: 0,
    } as never);

    expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      status: 'completed',
      result: {
        matchedCount: 3,
        deletedCount: 2,
        skippedCount: 1,
        policyId: 'policy-1',
        projectId: 10,
      },
    }));
    expect(execution.status).toBe('completed');
  });

  it('persists partial work and failed status for any task type', async () => {
    const result = { copied: 3, failed: 1 };
    taskRegistry.get.mockReturnValue({ execute: vi.fn().mockRejectedValue(new PartialTaskFailureError('Copy incomplete', result)) });
    const execution = await service.run({ id: 'schedule-1', jobType: 'generic-copy', executionCount: 4 } as never);
    expect(execution).toMatchObject({ status: 'failed', error: 'Copy incomplete', result });
    expect(scheduleRepo.update).toHaveBeenCalledWith('schedule-1', expect.objectContaining({ executionCount: 5, lastErrorMessage: 'Copy incomplete' }));
  });

  it('does not interpret arbitrary thrown result properties as partial task results', async () => {
    taskRegistry.get.mockReturnValue({ execute: vi.fn().mockRejectedValue(Object.assign(new Error('Ordinary failure'), { result: { private: true } })) });
    const execution = await service.run({ id: 'schedule-1', jobType: 'generic-copy', executionCount: 0 } as never);
    expect(execution).toMatchObject({ status: 'failed', error: 'Ordinary failure', result: null });
  });
});
