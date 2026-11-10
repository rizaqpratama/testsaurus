import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { SchedulerService } from '../src/platform/scheduling/scheduler.service';
import { SchedulePayloadPolicyRegistry } from '../src/platform/scheduling/schedule-payload-policy.registry';

describe('platform scheduler queries', () => {
  it('keeps the latest GitHub schedule lookup scoped to job type, payload and project', async () => {
    const query = {
      where: vi.fn().mockReturnThis(), andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(), getOne: vi.fn().mockResolvedValue(null),
    };
    const scheduleRepo = { createQueryBuilder: vi.fn().mockReturnValue(query) };
    const service = new SchedulerService(scheduleRepo as never, {} as never, {} as never, {} as never, new SchedulePayloadPolicyRegistry());
    await service.findLatest({ jobType: 'github-test-run-dispatch', payloadEquals: { testRunId: 7 }, projectId: 3 });
    expect(query.where).toHaveBeenCalledWith('schedule.jobType = :jobType', { jobType: 'github-test-run-dispatch' });
    expect(query.andWhere).toHaveBeenCalledWith('schedule.payload ->> :payloadKey0 = :payloadValue0', {
      payloadKey0: 'testRunId', payloadValue0: '7',
    });
    expect(query.andWhere).toHaveBeenCalledWith('schedule.projectId = :projectId', { projectId: 3 });
    expect(query.orderBy).toHaveBeenCalledWith('schedule.createdAt', 'DESC');
    await expect(service.findLatest({ jobType: 'x', payloadEquals: { 'unsafe field': 1 } })).rejects.toThrow(BadRequestException);
  });

  it('selects the newest execution for each requested schedule without the 50-row history limit', async () => {
    const rows = [
      { id: 'new-a', scheduleId: 'a' }, { id: 'new-b', scheduleId: 'b' }, { id: 'old-a', scheduleId: 'a' },
    ];
    const executionRepo = { find: vi.fn().mockResolvedValue(rows) };
    const service = new SchedulerService({} as never, executionRepo as never, {} as never, {} as never, new SchedulePayloadPolicyRegistry());
    expect(await service.latestExecutions(['a', 'b'])).toEqual(rows.slice(0, 2));
    expect(executionRepo.find).toHaveBeenCalledWith(expect.objectContaining({ order: { startedAt: 'DESC' } }));
    expect(await service.latestExecutions([])).toEqual([]);
    expect(executionRepo.find).toHaveBeenCalledTimes(1);
  });
});
