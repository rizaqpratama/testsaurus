import { AutomationReportingScheduleBootstrapService } from './automation-reporting-schedule-bootstrap.service';
describe('Unchanged daily reporting schedule', () => {
  it('keeps 00:10 UTC and the legacy job identity', async () => {
    const scheduler = { list: vi.fn().mockResolvedValue([]), create: vi.fn() };
    await new AutomationReportingScheduleBootstrapService(
      scheduler as any,
    ).onModuleInit();
    expect(scheduler.create).toHaveBeenCalledWith(
      expect.objectContaining({
        jobType: 'project-automation-failure-rate',
        cronExpression: '10 0 * * *',
        timezone: 'UTC',
        isEnabled: true,
      }),
    );
  });
  it('does not create another schedule when the existing job is present', async () => {
    const scheduler = {
      list: vi
        .fn()
        .mockResolvedValue([{ jobType: 'project-automation-failure-rate' }]),
      create: vi.fn(),
    };
    await new AutomationReportingScheduleBootstrapService(
      scheduler as any,
    ).onModuleInit();
    expect(scheduler.create).not.toHaveBeenCalled();
  });
});
