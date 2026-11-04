import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import type { ProjectGoogleChatNotificationConfig } from '@testsaurus/shared';
import {
  extractGoogleChatSpaceHint,
  validateGoogleChatWebhookUrl,
} from '@testsaurus/shared';
import { IntegrationCredentialsCryptoService } from '../platform/public/integration-credentials-crypto.service';
import { Project } from '../projects/project.entity';
import { GoogleChatNotificationService } from './google-chat-notification.service';
import { ProjectGoogleChatNotificationSettings } from './project-google-chat-notification-settings.entity';
import { TestRun } from './test-run.entity';
import { TestRunNotificationConfig } from './test-run-notification-config.entity';

@Injectable()
export class ProjectGoogleChatNotificationService {
  constructor(
    @InjectRepository(ProjectGoogleChatNotificationSettings)
    private readonly settingsRepo: Repository<ProjectGoogleChatNotificationSettings>,
    @InjectRepository(TestRunNotificationConfig)
    private readonly runConfigRepo: Repository<TestRunNotificationConfig>,
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    private readonly dataSource: DataSource,
    private readonly integrationCrypto: IntegrationCredentialsCryptoService,
    private readonly googleChat: GoogleChatNotificationService,
  ) {}

  async get(projectId: number): Promise<ProjectGoogleChatNotificationConfig> {
    await this.requireProject(projectId);
    const settings = await this.findSettings(projectId, { includeWebhook: true });
    const enabledTestRuns = await this.listEnabledTestRuns(projectId);
    return this.toDto(projectId, settings, enabledTestRuns);
  }

  async upsertWebhook(
    projectId: number,
    webhookUrl?: string,
  ): Promise<ProjectGoogleChatNotificationConfig> {
    await this.requireProject(projectId);
    const existing = await this.findSettings(projectId, { includeWebhook: true });
    const parsedWebhook = webhookUrl !== undefined ? this.parseWebhookUrl(webhookUrl) : undefined;

    if (parsedWebhook) {
      this.integrationCrypto.assertReady();
    }

    const entity = existing ?? this.settingsRepo.create({
      projectId,
      webhookUrl: null,
    });

    if (parsedWebhook) {
      entity.webhookUrl = this.integrationCrypto.encrypt('google_chat', parsedWebhook);
    }

    const saved = await this.settingsRepo.save(entity);
    const enabledTestRuns = await this.listEnabledTestRuns(projectId);
    return this.toDto(projectId, saved, enabledTestRuns);
  }

  async clearWebhook(projectId: number): Promise<void> {
    await this.requireProject(projectId);
    const existing = await this.findSettings(projectId, { includeWebhook: true });
    if (!existing) {
      return;
    }
    existing.webhookUrl = null;
    await this.settingsRepo.save(existing);
  }

  async replaceEnabledTestRuns(projectId: number, testRunIds: number[]): Promise<ProjectGoogleChatNotificationConfig> {
    await this.requireProject(projectId);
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

    const settings = await this.findSettings(projectId, { includeWebhook: true });
    const enabledTestRuns = await this.listEnabledTestRuns(projectId);
    return this.toDto(projectId, settings, enabledTestRuns);
  }

  async sendTest(projectId: number): Promise<void> {
    await this.requireProject(projectId);
    const settings = await this.findSettings(projectId, { includeWebhook: true });
    if (!settings?.webhookUrl) {
      throw new BadRequestException('Configure a Google Chat webhook before sending a test message');
    }

    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    const webhookUrl = this.decryptWebhook(settings.webhookUrl);
    await this.googleChat.sendTestNotification(webhookUrl, project?.name ?? `Project #${projectId}`);
  }

  async getWebhookContext(projectId: number): Promise<{ webhookConfigured: boolean; webhookSpaceHint: string | null; webhookUrl: string | null }> {
    const settings = await this.findSettings(projectId, { includeWebhook: true });
    if (!settings?.webhookUrl) {
      return { webhookConfigured: false, webhookSpaceHint: null, webhookUrl: null };
    }
    const webhookUrl = this.decryptWebhook(settings.webhookUrl);
    return {
      webhookConfigured: true,
      webhookSpaceHint: extractGoogleChatSpaceHint(webhookUrl),
      webhookUrl,
    };
  }

  private async listEnabledTestRuns(projectId: number) {
    const runs = await this.runRepo
      .createQueryBuilder('run')
      .innerJoin(TestRunNotificationConfig, 'config', 'config.testRunId = run.id AND config.enabled = true')
      .where('run.projectId = :projectId', { projectId })
      .andWhere('run.executionMode = :executionMode', { executionMode: 'automated' })
      .orderBy('run.id', 'ASC')
      .getMany();
    return runs.map((run) => ({
      id: run.id,
      name: run.name,
      branch: run.branch,
      status: run.status,
    }));
  }

  private async requireProject(projectId: number): Promise<Project> {
    const project = await this.projectRepo.findOne({ where: { id: projectId } });
    if (!project) {
      throw new NotFoundException(`Project #${projectId} not found`);
    }
    return project;
  }

  private async findSettings(
    projectId: number,
    options?: { includeWebhook?: boolean },
  ): Promise<ProjectGoogleChatNotificationSettings | null> {
    const qb = this.settingsRepo.createQueryBuilder('settings')
      .where('settings.projectId = :projectId', { projectId });

    if (options?.includeWebhook) {
      qb.addSelect('settings.webhookUrl');
    }

    return qb.getOne();
  }

  private parseWebhookUrl(raw: string): string {
    try {
      return validateGoogleChatWebhookUrl(raw);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid Google Chat webhook URL';
      throw new BadRequestException(message);
    }
  }

  private decryptWebhook(value: string): string {
    return this.integrationCrypto.decrypt('google_chat', value);
  }

  private toDto(
    projectId: number,
    settings: ProjectGoogleChatNotificationSettings | null,
    enabledTestRuns: Array<{ id: number; name: string; branch: string | null; status: string }>,
  ): ProjectGoogleChatNotificationConfig {
    const webhookHint = settings?.webhookUrl
      ? extractGoogleChatSpaceHint(this.decryptWebhook(settings.webhookUrl))
      : null;

    return {
      projectId,
      webhookConfigured: !!settings?.webhookUrl,
      webhookSpaceHint: webhookHint,
      enabledTestRunIds: enabledTestRuns.map((run) => run.id),
      enabledTestRuns,
      createdAt: settings?.createdAt ?? null,
      updatedAt: settings?.updatedAt ?? null,
    };
  }
}
