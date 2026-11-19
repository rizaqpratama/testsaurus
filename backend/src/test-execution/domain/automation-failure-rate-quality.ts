import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { AutomationFailureRate } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { ProjectAutomationFailureRateSnapshot } from './project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationReportingSettings } from './project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from './project-dashboard-automation-test-run.entity';

/** Current availability and totals of a project's automation failure rate. */
@Injectable()
export class AutomationFailureRateQuality {
  constructor(
    @InjectRepository(ProjectDashboardAutomationTestRun) private readonly selectionRepo: Repository<ProjectDashboardAutomationTestRun>,
    @InjectRepository(ProjectAutomationFailureRateSnapshot) private readonly snapshotRepo: Repository<ProjectAutomationFailureRateSnapshot>,
    @InjectRepository(ProjectAutomationReportingSettings) private readonly settingsRepo: Repository<ProjectAutomationReportingSettings>,
  ) {}

  async quality(projectId: number): Promise<AutomationFailureRate> {
    const selections = await this.selectionRepo.find({ where: { projectId }, order: { createdAt: 'DESC' } });
    if (!selections.length) return this.empty('not_configured', 0, 'Select automated test runs in Test Runs Measurement settings.');
    const latest = await this.snapshotRepo.findOne({ where: { projectId }, order: { calculatedAt: 'DESC', id: 'DESC' } });
    if (!latest) return this.empty('awaiting_refresh', selections.length, 'The first report will be calculated during the next daily refresh.');
    const settings = await this.settingsRepo.findOne({ where: { projectId } });
    const changedAfterSnapshot = !!settings && settings.updatedAt > latest.calculatedAt;
    const overdue = Date.now() - latest.calculatedAt.getTime() > 26 * 60 * 60 * 1000;
    const availability = changedAfterSnapshot || overdue ? 'stale' : latest.contributingRunCount ? 'ready' : 'no_eligible_results';
    return {
      availability,
      snapshotId: latest.id,
      selectedRunCount: selections.length,
      contributingRunCount: latest.contributingRunCount,
      executedCount: latest.executedCount,
      failedCount: latest.failedCount,
      errorCount: latest.errorCount,
      failureRate: latest.failureRate === null ? null : Number(latest.failureRate),
      calculatedAt: latest.calculatedAt.toISOString(),
      ...(availability === 'stale' ? { message: 'Showing the latest completed calculation; a refresh is pending or failed.' } : {}),
    };
  }

  private empty(availability: 'not_configured' | 'awaiting_refresh', selectedRunCount: number, message: string): AutomationFailureRate {
    return { availability, snapshotId: null, selectedRunCount, contributingRunCount: 0, executedCount: 0, failedCount: 0, errorCount: 0, failureRate: null, calculatedAt: null, message };
  }
}
