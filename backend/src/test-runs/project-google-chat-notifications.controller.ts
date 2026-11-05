import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../identity/public/auth.guard';
import { ProjectScopeGuard } from '../identity/public/project-scope.guard';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import {
  ReplaceProjectGoogleChatNotificationTestRunsDto,
  UpsertProjectGoogleChatNotificationDto,
} from './dto/project-google-chat-notification.dto';
import { ProjectGoogleChatNotificationService } from './project-google-chat-notification.service';

@Controller('projects/:projectId/google-chat-notifications')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ProjectGoogleChatNotificationsController {
  constructor(private readonly service: ProjectGoogleChatNotificationService) {}

  @Get()
  @RequireScope(Scope.READ_TEST_RUNS)
  get(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.get(projectId);
  }

  @Put()
  @RequireScope(Scope.WRITE_TEST_RUNS)
  upsertWebhook(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: UpsertProjectGoogleChatNotificationDto,
  ) {
    return this.service.upsertWebhook(projectId, dto.webhookUrl);
  }

  @Put('test-runs')
  @RequireScope(Scope.WRITE_TEST_RUNS)
  replaceEnabledTestRuns(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ReplaceProjectGoogleChatNotificationTestRunsDto,
  ) {
    return this.service.replaceEnabledTestRuns(projectId, dto.testRunIds);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_RUNS)
  clearWebhook(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.clearWebhook(projectId);
  }

  @Post('test')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_RUNS)
  async sendTest(@Param('projectId', ParseIntPipe) projectId: number) {
    await this.service.sendTest(projectId);
  }
}
