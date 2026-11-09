import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ClearProjectGoogleChatWebhookUseCase } from './clear-project-google-chat-webhook.use-case';

@ApiTags('ProjectGoogleChatNotifications')
@Controller('projects/:projectId/google-chat-notifications')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ClearProjectGoogleChatWebhookController {
  constructor(private readonly operation: ClearProjectGoogleChatWebhookUseCase) {}

  @Delete()
  @ApiOperation({ operationId: 'ProjectGoogleChatNotificationsController_clearWebhook', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_RUNS)
  clearWebhook(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
