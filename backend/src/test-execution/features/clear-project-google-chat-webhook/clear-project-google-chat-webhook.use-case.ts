import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProjectGoogleChatNotificationSettings } from '../../domain/project-google-chat-notification-settings.entity';
import { ProjectGoogleChatNotifications } from '../../domain/project-google-chat-notifications';

@Injectable()
export class ClearProjectGoogleChatWebhookUseCase {
  constructor(
    @InjectRepository(ProjectGoogleChatNotificationSettings)
    private readonly settingsRepo: Repository<ProjectGoogleChatNotificationSettings>,
    private readonly notifications: ProjectGoogleChatNotifications,
  ) {}

  async execute(input: { projectId: number }): Promise<void> {
    const { projectId } = input;
    await this.notifications.requireProject(projectId);
    const existing = await this.notifications.findSettings(projectId, { includeWebhook: true });
    if (!existing) {
      return;
    }
    existing.webhookUrl = null;
    await this.settingsRepo.save(existing);
  }
}
