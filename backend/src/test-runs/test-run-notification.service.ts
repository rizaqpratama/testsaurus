import type { TestRunIngestDiagnostics } from '@testsaurus/shared';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TestRun } from './test-run.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestRunNotificationConfig } from './test-run-notification-config.entity';
import {
  GoogleChatIngestNotificationContext,
  GoogleChatNotificationService,
} from './google-chat-notification.service';
import { ProjectGoogleChatNotificationService } from './project-google-chat-notification.service';

@Injectable()
export class TestRunNotificationService {
  private readonly logger = new Logger(TestRunNotificationService.name);

  constructor(
    @InjectRepository(TestRunNotificationConfig)
    private readonly configRepo: Repository<TestRunNotificationConfig>,
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    @InjectRepository(TestRunIngest)
    private readonly ingestRepo: Repository<TestRunIngest>,
    private readonly projectNotifications: ProjectGoogleChatNotificationService,
    private readonly googleChat: GoogleChatNotificationService,
  ) {}

  async notifyAfterIngest(
    testRunId: number,
    executionId: number,
    summary: GoogleChatIngestNotificationContext['summary'],
    unmatchedTitleCount: number,
    ingestDiagnostics?: TestRunIngestDiagnostics,
    attempt?: GoogleChatIngestNotificationContext['attempt'],
  ): Promise<void> {
    const config = await this.configRepo.findOne({ where: { testRunId } });
    if (!config?.enabled) {
      return;
    }

    const run = await this.runRepo.findOne({ where: { id: testRunId } });
    const execution = await this.executionRepo.findOne({ where: { id: executionId, testRunId } });
    if (!run || !execution) {
      return;
    }

    const webhook = await this.projectNotifications.getWebhookContext(run.projectId);
    if (!webhook.webhookUrl) {
      return;
    }

    const rerunNumber = await this.ingestRepo.count({
      where: { testRunExecutionId: executionId },
    });
    const durationMs = execution.startedAt && execution.finishedAt
      ? execution.finishedAt.getTime() - execution.startedAt.getTime()
      : null;

    const context: GoogleChatIngestNotificationContext = {
      projectId: run.projectId,
      testRunId: run.id,
      testRunName: run.name,
      executionId: execution.id,
      executionIndex: execution.executionIndex,
      executionStatus: execution.status === 'failed' ? 'failed' : 'completed',
      branch: execution.branch,
      githubWorkflowUrl: attempt?.githubWorkflowUrl ?? execution.githubWorkflowUrl,
      summary,
      attempt,
      unmatchedTitleCount,
      ingestDiagnostics,
      rerunNumber: rerunNumber > 0 ? rerunNumber : 1,
      durationMs,
    };

    try {
      await this.googleChat.sendIngestNotification(webhook.webhookUrl, context);
      config.lastNotifiedAt = new Date();
      config.lastNotifiedExecutionId = execution.id;
      config.lastError = null;
      await this.configRepo.save(config);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to send Google Chat notification';
      this.logger.warn(`Google Chat notification failed for test run #${testRunId}: ${message}`);
      config.lastError = message;
      await this.configRepo.save(config);
    }
  }
}
