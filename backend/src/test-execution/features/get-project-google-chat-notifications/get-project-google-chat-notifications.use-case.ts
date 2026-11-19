import { Injectable } from '@nestjs/common';
import { ProjectGoogleChatNotifications } from '../../domain/project-google-chat-notifications';
import type { ProjectGoogleChatNotificationConfig } from '@testsaurus/shared';

@Injectable()
export class GetProjectGoogleChatNotificationsUseCase {
  constructor(
    private readonly notifications: ProjectGoogleChatNotifications,
  ) {}

  async execute(input: { projectId: number }): Promise<ProjectGoogleChatNotificationConfig> {
    const { projectId } = input;
    await this.notifications.requireProject(projectId);
    const settings = await this.notifications.findSettings(projectId, { includeWebhook: true });
    const enabledTestRuns = await this.notifications.listEnabledTestRuns(projectId);
    return this.notifications.toDto(projectId, settings, enabledTestRuns);
  }
}
