import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThanOrEqual, Repository } from 'typeorm';
import { redactRepairText } from '@testsaurus/shared';
import { AutomationRepairSettingsEntity } from './automation-repair-settings.entity';
import { AutomationRepairsService } from './automation-repairs.service';
import { nextRepairSchedule } from './automation-repair-schedule';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { Scope } from '../common/scopes';

@Injectable()
export class AutomationRepairSchedulerService {
  private busy = false;
  private readonly logger = new Logger(AutomationRepairSchedulerService.name);
  constructor(private readonly dataSource: DataSource,
    @InjectRepository(AutomationRepairSettingsEntity) private readonly settings: Repository<AutomationRepairSettingsEntity>,
    private readonly repairs: AutomationRepairsService, private readonly users: UsersService) {}

  @Interval(30_000)
  async queueDue(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const now = new Date();
      const due = await this.settings.find({ where: { queueMode: 'daily', nextScheduledAt: LessThanOrEqual(now) } });
      for (const candidate of due) await this.queueProject(candidate.projectId, now);
    } catch (error) { this.logger.error(redactRepairText(error instanceof Error ? error.message : 'Repair scheduling failed', 1000)); }
    finally { this.busy = false; }
  }

  private async queueProject(projectId: number, now: Date): Promise<void> {
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    let locked = false;
    try {
      locked = (await runner.query('SELECT pg_try_advisory_lock($1,$2) AS locked', [179187, projectId]))[0].locked;
      if (!locked) return;
      const config = await this.settings.findOneBy({ projectId });
      if (!config || config.queueMode !== 'daily' || !config.nextScheduledAt || config.nextScheduledAt > now) return;
      const errors: string[] = [];
      try {
        const owner = config.scheduledByUserId && await runner.manager.findOneBy(User, { id: config.scheduledByUserId });
        const roles = owner ? await this.users.getUserProjectRoles(owner.id, projectId) : [];
        if (!owner || (!owner.isSuperAdmin && !roles.some((role) => role.scopes?.includes(Scope.WRITE_TEST_RUNS)))) throw new Error('Schedule owner no longer has permission to queue repairs');
        // A completed ingest record is required: result status alone can precede attachment upload.
        const runs = await runner.manager.getRepository(TestRun).createQueryBuilder('run')
          .innerJoin('test_run_executions', 'execution', 'execution.id = run."currentExecutionId"')
          .where('run.projectId = :projectId AND run.repairAgentEnabled = true AND run.executionMode = :mode', { projectId, mode: 'automated' })
          .andWhere('execution.status = :failed AND execution.finishedAt >= :since AND execution.finishedAt <= :now', { failed: 'failed', since: new Date(now.getTime() - 24 * 60 * 60_000), now })
          .andWhere('EXISTS (SELECT 1 FROM test_run_ingests ingest WHERE ingest."testRunExecutionId" = execution.id)')
          .orderBy('run.id', 'ASC').getMany();
        for (const run of runs) {
          try {
            const failures = await runner.manager.find(TestRunItem, { where: { testRunId: run.id, testRunExecutionId: run.currentExecutionId! }, order: { id: 'ASC' } });
            const selected = failures.filter((item) => item.tcRefId && ['failed', 'error'].includes(item.executionStatus));
            for (let offset = 0; offset < selected.length; offset += 20) {
              await this.repairs.createForExecution(run.id, owner.id, { executionId: run.currentExecutionId!, itemIds: selected.slice(offset, offset + 20).map((item) => item.id) });
            }
          } catch (error) { errors.push(`Run #${run.id}: ${error instanceof Error ? error.message : 'queue failed'}`); }
        }
      } catch (error) { errors.push(error instanceof Error ? error.message : 'Daily queue failed'); }
      await this.settings.update({ projectId, queueMode: 'daily', dailyTime: config.dailyTime, timeZone: config.timeZone, nextScheduledAt: LessThanOrEqual(now) }, {
        lastScheduledAt: now, nextScheduledAt: nextRepairSchedule(config.dailyTime, config.timeZone, now),
        scheduleError: errors.length ? redactRepairText(errors.join('\n'), 3000) : null,
      });
    } finally {
      if (locked) await runner.query('SELECT pg_advisory_unlock($1,$2)', [179187, projectId]);
      await runner.release();
    }
  }
}
