import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOAuth2,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UserThrottlerGuard } from '../../../identity/public/user-throttler.guard';
import { ListAiChatSessionsUseCase } from './list-ai-chat-sessions.use-case';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class ListAiChatSessionsController {
  constructor(private readonly operation: ListAiChatSessionsUseCase) {}

  @Get('projects/:projectId/ai/sessions')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ operationId: 'AiChatController_listSessions', summary: 'List all AI chat sessions for a project' })
  @ApiParam({ name: 'projectId', type: Number, description: 'Project ID' })
  @ApiResponse({ status: 200, description: 'Sessions retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  listSessions(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.operation.execute({ projectId, userId: req.user.id });
  }
}
