import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { extractGoogleChatSpaceHint } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { GoogleChatCredentialsFacade } from '../../identity/public/google-chat-credentials.facade';
import { ExecutionCatalogFacade } from '../../test-management/public/execution-catalog.facade';
import { ProjectGoogleChatNotificationSettings } from './project-google-chat-notification-settings.entity';
import { TestRunNotificationConfig } from './test-run-notification-config.entity';
import { TestRun } from './test-run.entity';
import type { ProjectGoogleChatNotificationConfig } from '@testsaurus/shared';

@Injectable()
export class ProjectGoogleChatNotifications {
  constructor(
    @InjectRepository(ProjectGoogleChatNotificationSettings)
    private readonly settingsRepo: Repository<ProjectGoogleChatNotificationSettings>,
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    private readonly catalog: ExecutionCatalogFacade,
    private readonly credentials: GoogleChatCredentialsFacade,
  ) {}

  toDto(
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

  async listEnabledTestRuns(projectId: number) {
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

  async findSettings(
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

  async requireProject(projectId: number): Promise<{ id: number; name: string }> {
    const project = await this.catalog.projectLabel(projectId);
    if (!project) {
      throw new NotFoundException(`Project #${projectId} not found`);
    }
    return project;
  }

  decryptWebhook(value: string): string {
    return this.credentials.open(value);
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
}
