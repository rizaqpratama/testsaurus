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
import { ReplaceProjectGoogleChatNotificationTestRunsDto } from '../../../test-runs/dto/project-google-chat-notification.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReplaceProjectGoogleChatTestRunsUseCase } from './replace-project-google-chat-test-runs.use-case';

@ApiTags('ProjectGoogleChatNotifications')
@Controller('projects/:projectId/google-chat-notifications')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ReplaceProjectGoogleChatTestRunsController {
  constructor(private readonly operation: ReplaceProjectGoogleChatTestRunsUseCase) {}

  @Put('test-runs')
  @ApiOperation({ operationId: 'ProjectGoogleChatNotificationsController_replaceEnabledTestRuns', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS)
  replaceEnabledTestRuns(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ReplaceProjectGoogleChatNotificationTestRunsDto,
  ) {
    return this.operation.execute({ projectId, testRunIds: dto.testRunIds });
  }
}
