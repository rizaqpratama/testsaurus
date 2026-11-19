import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { validateGoogleChatWebhookUrl } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { GoogleChatCredentialsFacade } from '../../../identity/public/google-chat-credentials.facade';
import { ProjectGoogleChatNotificationSettings } from '../../domain/project-google-chat-notification-settings.entity';
import { ProjectGoogleChatNotifications } from '../../domain/project-google-chat-notifications';
import type { ProjectGoogleChatNotificationConfig } from '@testsaurus/shared';

@Injectable()
export class UpsertProjectGoogleChatWebhookUseCase {
  constructor(
    @InjectRepository(ProjectGoogleChatNotificationSettings)
    private readonly settingsRepo: Repository<ProjectGoogleChatNotificationSettings>,
    private readonly credentials: GoogleChatCredentialsFacade,
    private readonly notifications: ProjectGoogleChatNotifications,
  ) {}

  private parseWebhookUrl(raw: string): string {
    try {
      return validateGoogleChatWebhookUrl(raw);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid Google Chat webhook URL';
      throw new BadRequestException(message);
    }
  }

  async execute(input: { projectId: number; webhookUrl?: string }): Promise<ProjectGoogleChatNotificationConfig> {
    const { projectId, webhookUrl } = input;
    await this.notifications.requireProject(projectId);
    const existing = await this.notifications.findSettings(projectId, { includeWebhook: true });
    const parsedWebhook = webhookUrl !== undefined ? this.parseWebhookUrl(webhookUrl) : undefined;

    if (parsedWebhook) {
      this.credentials.assertReady();
    }

    const entity = existing ?? this.settingsRepo.create({
      projectId,
      webhookUrl: null,
    });

    if (parsedWebhook) {
      entity.webhookUrl = this.credentials.seal(parsedWebhook);
    }

    const saved = await this.settingsRepo.save(entity);
    const enabledTestRuns = await this.notifications.listEnabledTestRuns(projectId);
    return this.notifications.toDto(projectId, saved, enabledTestRuns);
  }
}
