import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SendProjectGoogleChatTestMessageUseCase } from './send-project-google-chat-test-message.use-case';

@ApiTags('ProjectGoogleChatNotifications')
@Controller('projects/:projectId/google-chat-notifications')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class SendProjectGoogleChatTestMessageController {
  constructor(private readonly operation: SendProjectGoogleChatTestMessageUseCase) {}

  @Post('test')
  @ApiOperation({ operationId: 'ProjectGoogleChatNotificationsController_sendTest', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.WRITE_TEST_RUNS)
  async sendTest(@Param('projectId', ParseIntPipe) projectId: number) {
    await this.operation.execute({ projectId });
  }
}
