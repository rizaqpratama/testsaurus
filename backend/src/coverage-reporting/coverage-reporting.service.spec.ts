import { describe, expect, it, vi } from 'vitest';
import {
  summarizeCoverage,
  CoverageReportingService,
} from './coverage-reporting.service';
import { CoverageReportingScheduleBootstrapService } from './coverage-reporting-schedule-bootstrap.service';

describe('Test Coverage source summary', () => {
  it('counts every active source category in the denominator, including unknown legacy values', () => {
    expect(
      summarizeCoverage([
        { category: 'auto', count: '2' },
        { category: 'manual', count: '1' },
        { category: 'skipped', count: '1' },
        { category: 'legacy', count: '1' },
      ]),
    ).toMatchObject({
      autoCount: 2,
      eligibleCount: 5,
      coveragePercent: '40.0000',
      availability: 'ready',
      categoryCounts: { auto: 2, manual: 1, skipped: 1, unknown: 1 },
    });
  });
  it('counts stale like manual and reaches 100% when every eligible case is auto', () => {
    expect(summarizeCoverage([{ category: 'auto', count: 40 }, { category: 'stale', count: 84 }, { category: 'manual', count: 1 }]))
      .toMatchObject({ eligibleCount: 125, coveragePercent: '32.0000' });
    expect(summarizeCoverage([{ category: 'auto', count: 5 }]))
      .toMatchObject({ eligibleCount: 5, coveragePercent: '100.0000' });
  });
  it('preserves the empty-population state', () => {
    expect(summarizeCoverage([])).toMatchObject({
      eligibleCount: 0,
      autoCount: 0,
      coveragePercent: null,
      availability: 'no_eligible_cases',
    });
    expect(summarizeCoverage([{ category: 'manual', count: 2 }])).toMatchObject(
      {
        eligibleCount: 2,
        autoCount: 0,
        coveragePercent: '0.0000',
        availability: 'ready',
      },
    );
  });
  it('isolates project failures while preserving successful captures for retry', async () => {
    const service = new CoverageReportingService(
      {} as any,
      {
        find: vi.fn().mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }]),
      } as any,
    );
    const capture = vi
      .spyOn(service, 'captureProject')
      .mockImplementation(async (id) => {
        if (id === 2) throw new Error('temporary source error');
        return 'created';
      });
    await expect(
      service.captureAll(new Date('2026-10-08T01:00:00Z')),
    ).rejects.toThrow('project(s): 2');
    expect(capture.mock.calls.map((call) => call[0])).toEqual([1, 2, 3]);
  });
});

describe('Daily coverage schedule', () => {
  it('registers one UTC job after the existing 00:20 automation health check', async () => {
    const scheduler = { list: vi.fn().mockResolvedValue([]), create: vi.fn() };
    await new CoverageReportingScheduleBootstrapService(
      scheduler as any,
    ).onModuleInit();
    expect(scheduler.create).toHaveBeenCalledWith(
      expect.objectContaining({
        jobType: 'project-test-coverage',
        cronExpression: '0 1 * * *',
        timezone: 'UTC',
      }),
    );
    scheduler.list.mockResolvedValue([{ jobType: 'project-test-coverage' }]);
    scheduler.create.mockClear();
    await new CoverageReportingScheduleBootstrapService(
      scheduler as any,
    ).onModuleInit();
    expect(scheduler.create).not.toHaveBeenCalled();
  });
});
