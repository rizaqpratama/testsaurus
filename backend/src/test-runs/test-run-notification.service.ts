import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type {
  TestRunNotificationConfig as TestRunNotificationConfigDto,
  UpsertTestRunNotificationConfigPayload,
} from '@testsaurus/shared';
import {
  extractGoogleChatSpaceHint,
  validateGoogleChatWebhookUrl,
} from '@testsaurus/shared';
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';
import { TestRun } from './test-run.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestRunNotificationConfig } from './test-run-notification-config.entity';
import {
  GoogleChatIngestNotificationContext,
  GoogleChatNotificationService,
} from './google-chat-notification.service';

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
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
    private readonly googleChat: GoogleChatNotificationService,
  ) {}

  async get(testRunId: number): Promise<TestRunNotificationConfigDto> {
    await this.requireAutomatedRun(testRunId);
    const config = await this.findConfigForRun(testRunId, { includeWebhook: true });
    if (!config) {
      throw new NotFoundException(`No notification config found for test run #${testRunId}`);
    }
    return this.toDto(config);
  }

  async upsert(
    testRunId: number,
    payload: UpsertTestRunNotificationConfigPayload,
  ): Promise<TestRunNotificationConfigDto> {
    await this.requireAutomatedRun(testRunId);

    const existing = await this.findConfigForRun(testRunId, { includeWebhook: true });
    const webhookUrl = payload.webhookUrl !== undefined
      ? this.parseWebhookUrl(payload.webhookUrl)
      : undefined;

    if (payload.enabled && !webhookUrl && !existing?.webhookUrl) {
      throw new BadRequestException('Webhook URL is required when notifications are enabled');
    }

    if (webhookUrl) {
      this.integrationCrypto.assertReady();
    }

    const entity = existing ?? this.configRepo.create({
      testRunId,
      channel: 'google_chat',
      enabled: false,
      webhookUrl: null,
      lastNotifiedAt: null,
      lastNotifiedExecutionId: null,
      lastError: null,
    });

    entity.enabled = payload.enabled;
    if (webhookUrl) {
      entity.webhookUrl = this.integrationCrypto.encrypt('google_chat', webhookUrl);
      entity.lastError = null;
    }

    const saved = await this.configRepo.save(entity);
    return this.toDto(saved);
  }

  async remove(testRunId: number): Promise<void> {
    await this.requireAutomatedRun(testRunId);
    const config = await this.findConfigForRun(testRunId);
    if (!config) {
      throw new NotFoundException(`No notification config found for test run #${testRunId}`);
    }
    await this.configRepo.delete({ testRunId });
  }

  async sendTest(testRunId: number): Promise<void> {
    const run = await this.requireAutomatedRun(testRunId);
    const config = await this.findConfigForRun(testRunId, { includeWebhook: true });
    if (!config?.webhookUrl) {
      throw new BadRequestException('Configure a Google Chat webhook before sending a test message');
    }

    const webhookUrl = this.decryptWebhook(config.webhookUrl);
    try {
      await this.googleChat.sendTestNotification(webhookUrl, run.name);
      config.lastError = null;
      await this.configRepo.save(config);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to send test notification';
      config.lastError = message;
      await this.configRepo.save(config);
      throw new BadRequestException(message);
    }
  }

  async notifyAfterIngest(
    testRunId: number,
    executionId: number,
    summary: GoogleChatIngestNotificationContext['summary'],
    unmatchedTitleCount: number,
  ): Promise<void> {
    const config = await this.findConfigForRun(testRunId, { includeWebhook: true });
    if (!config?.enabled || !config.webhookUrl) {
      return;
    }

    const run = await this.runRepo.findOne({ where: { id: testRunId } });
    const execution = await this.executionRepo.findOne({ where: { id: executionId, testRunId } });
    if (!run || !execution) {
      return;
    }

    const rerunNumber = await this.ingestRepo.count({
      where: { testRunExecutionId: executionId },
    });
    const durationMs = execution.startedAt && execution.finishedAt
      ? execution.finishedAt.getTime() - execution.startedAt.getTime()
      : null;

    const webhookUrl = this.decryptWebhook(config.webhookUrl);
    const context: GoogleChatIngestNotificationContext = {
      projectId: run.projectId,
      testRunId: run.id,
      testRunName: run.name,
      executionId: execution.id,
      executionIndex: execution.executionIndex,
      executionStatus: execution.status === 'failed' ? 'failed' : 'completed',
      branch: execution.branch,
      githubWorkflowUrl: execution.githubWorkflowUrl,
      summary,
      unmatchedTitleCount,
      rerunNumber: rerunNumber > 0 ? rerunNumber : 1,
      durationMs,
    };

    try {
      await this.googleChat.sendIngestNotification(webhookUrl, context);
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

  private parseWebhookUrl(raw: string): string {
    try {
      return validateGoogleChatWebhookUrl(raw);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid Google Chat webhook URL';
      throw new BadRequestException(message);
    }
  }

  private async requireAutomatedRun(testRunId: number): Promise<TestRun> {
    const run = await this.runRepo.findOne({ where: { id: testRunId } });
    if (!run) {
      throw new NotFoundException(`Test run #${testRunId} not found`);
    }
    if (run.executionMode !== 'automated') {
      throw new BadRequestException('Notifications are only supported for automated test runs');
    }
    return run;
  }

  private async findConfigForRun(
    testRunId: number,
    options?: { includeWebhook?: boolean },
  ): Promise<TestRunNotificationConfig | null> {
    const qb = this.configRepo.createQueryBuilder('config')
      .where('config.testRunId = :testRunId', { testRunId });

    if (options?.includeWebhook) {
      qb.addSelect('config.webhookUrl');
    }

    return qb.getOne();
  }

  private decryptWebhook(value: string): string {
    return this.integrationCrypto.decrypt('google_chat', value);
  }

  private toDto(config: TestRunNotificationConfig): TestRunNotificationConfigDto {
    const webhookHint = config.webhookUrl
      ? extractGoogleChatSpaceHint(this.decryptWebhook(config.webhookUrl))
      : null;

    return {
      testRunId: config.testRunId,
      channel: config.channel,
      enabled: config.enabled,
      webhookConfigured: !!config.webhookUrl,
      webhookSpaceHint: webhookHint,
      lastNotifiedAt: config.lastNotifiedAt ?? null,
      lastNotifiedExecutionId: config.lastNotifiedExecutionId ?? null,
      lastError: config.lastError ?? null,
      createdAt: config.createdAt,
      updatedAt: config.updatedAt,
    };
  }
}
