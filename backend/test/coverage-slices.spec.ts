import { CoverageReportingScheduleBootstrapService } from '../src/test-management/adapters/coverage-reporting-schedule-bootstrap.service';
import { summarizeCoverage } from '../src/test-management/domain/coverage-summary';
import { CaptureAllProjectCoverageUseCase } from '../src/test-management/features/capture-all-project-coverage/capture-all-project-coverage.use-case';

describe('Test Coverage source summary', () => {
  it('counts only the four eligible categories and ignores excluded or unknown values', () => {
    expect(
      summarizeCoverage([
        { category: 'auto', count: '2' },
        { category: 'manual', count: '1' },
        { category: 'modified', count: '1' },
        { category: 'stale', count: '1' },
        { category: 'other', count: '1' },
        { category: null, count: '1' },
        { category: 'skipped', count: '1' },
        { category: 'legacy', count: '1' },
      ]),
    ).toMatchObject({
      autoCount: 2,
      eligibleCount: 5,
      coveragePercent: '40.0000',
      availability: 'ready',
      categoryCounts: { auto: 2, manual: 1, modified: 1, stale: 1, skipped: 0, other: 0, unknown: 0 },
    });
  });
  it('counts stale like manual and reaches 100% when every eligible case is auto', () => {
    expect(summarizeCoverage([{ category: 'auto', count: 40 }, { category: 'stale', count: 84 }, { category: 'manual', count: 1 }]))
      .toMatchObject({ eligibleCount: 125, coveragePercent: '32.0000' });
    expect(summarizeCoverage([{ category: 'auto', count: 5 }]))
      .toMatchObject({ eligibleCount: 5, coveragePercent: '100.0000' });
  });
  it('preserves the empty-population state', () => {
    expect(summarizeCoverage([{ category: 'skipped', count: 3 }, { category: null, count: 2 }, { category: 'legacy', count: 1 }])).toMatchObject({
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
    const capture = vi.fn().mockImplementation(async (id: number) => {
      if (id === 2) throw new Error('temporary source error');
      return 'created';
    });
    const service = new CaptureAllProjectCoverageUseCase({ find: vi.fn().mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }]) } as any, { capture } as any);
    await expect(
      service.execute({ now: new Date('2026-10-08T01:00:00Z') }),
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
