import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpsertProjectGoogleChatNotificationDto } from '../../../test-runs/dto/project-google-chat-notification.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UpsertProjectGoogleChatWebhookUseCase } from './upsert-project-google-chat-webhook.use-case';

@ApiTags('ProjectGoogleChatNotifications')
@Controller('projects/:projectId/google-chat-notifications')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class UpsertProjectGoogleChatWebhookController {
  constructor(private readonly operation: UpsertProjectGoogleChatWebhookUseCase) {}

  @Put()
  @ApiOperation({ operationId: 'ProjectGoogleChatNotificationsController_upsertWebhook', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS)
  upsertWebhook(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: UpsertProjectGoogleChatNotificationDto,
  ) {
    return this.operation.execute({ projectId, webhookUrl: dto.webhookUrl });
  }
}
