import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { TestRunNotificationConfig } from '../../domain/test-run-notification-config.entity';
import { TestRun } from '../../domain/test-run.entity';
import { ProjectGoogleChatNotifications } from '../../domain/project-google-chat-notifications';
import type { ProjectGoogleChatNotificationConfig } from '@testsaurus/shared';

@Injectable()
export class ReplaceProjectGoogleChatTestRunsUseCase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly notifications: ProjectGoogleChatNotifications,
  ) {}

  async execute(input: { projectId: number; testRunIds: number[] }): Promise<ProjectGoogleChatNotificationConfig> {
    const { projectId, testRunIds } = input;
    await this.notifications.requireProject(projectId);
    if (new Set(testRunIds).size !== testRunIds.length) {
      throw new BadRequestException('testRunIds must not contain duplicates');
    }

    await this.dataSource.transaction(async (manager) => {
      const runs = testRunIds.length
        ? await manager.getRepository(TestRun).find({ where: { id: In(testRunIds) } })
        : [];
      if (runs.length !== testRunIds.length || runs.some((run) => run.projectId !== projectId || run.executionMode !== 'automated')) {
        throw new BadRequestException('Every selected test run must be an automated test run in this project');
      }

      const configRepo = manager.getRepository(TestRunNotificationConfig);
      const automatedRuns = await manager.getRepository(TestRun).find({
        where: { projectId, executionMode: 'automated' },
        select: ['id'],
      });
      const automatedRunIds = automatedRuns.map((run) => run.id);
      const selected = new Set(testRunIds);

      for (const runId of automatedRunIds) {
        const shouldEnable = selected.has(runId);
        const existing = await configRepo.findOne({ where: { testRunId: runId } });
        if (shouldEnable) {
          if (existing) {
            existing.enabled = true;
            await configRepo.save(existing);
          } else {
            await configRepo.save(configRepo.create({
              testRunId: runId,
              enabled: true,
              lastNotifiedAt: null,
              lastNotifiedExecutionId: null,
              lastError: null,
            }));
          }
        } else if (existing?.enabled) {
          existing.enabled = false;
          await configRepo.save(existing);
        }
      }
    });

    const settings = await this.notifications.findSettings(projectId, { includeWebhook: true });
    const enabledTestRuns = await this.notifications.listEnabledTestRuns(projectId);
    return this.notifications.toDto(projectId, settings, enabledTestRuns);
  }
}
