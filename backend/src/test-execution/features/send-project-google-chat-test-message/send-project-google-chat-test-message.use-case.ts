import { BadRequestException, Injectable } from '@nestjs/common';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { GoogleChatNotificationService } from '../../../test-runs/google-chat-notification.service';
import { ProjectGoogleChatNotifications } from '../../domain/project-google-chat-notifications';

@Injectable()
export class SendProjectGoogleChatTestMessageUseCase {
  constructor(
    private readonly catalog: ExecutionCatalogFacade,
    private readonly googleChat: GoogleChatNotificationService,
    private readonly notifications: ProjectGoogleChatNotifications,
  ) {}

  async execute(input: { projectId: number }): Promise<void> {
    const { projectId } = input;
    await this.notifications.requireProject(projectId);
    const settings = await this.notifications.findSettings(projectId, { includeWebhook: true });
    if (!settings?.webhookUrl) {
      throw new BadRequestException('Configure a Google Chat webhook before sending a test message');
    }

    const project = await this.catalog.projectLabel(projectId);
    const webhookUrl = this.notifications.decryptWebhook(settings.webhookUrl);
    await this.googleChat.sendTestNotification(webhookUrl, project?.name ?? `Project #${projectId}`);
  }
}
