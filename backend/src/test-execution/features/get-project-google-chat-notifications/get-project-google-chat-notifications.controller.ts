import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { GetProjectGoogleChatNotificationsUseCase } from './get-project-google-chat-notifications.use-case';

@ApiTags('ProjectGoogleChatNotifications')
@Controller('projects/:projectId/google-chat-notifications')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class GetProjectGoogleChatNotificationsController {
  constructor(private readonly operation: GetProjectGoogleChatNotificationsUseCase) {}

  @Get()
  @ApiOperation({ operationId: 'ProjectGoogleChatNotificationsController_get', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  get(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
