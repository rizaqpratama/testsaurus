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
import { GetAiChatSessionUseCase } from './get-ai-chat-session.use-case';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class GetAiChatSessionController {
  constructor(private readonly operation: GetAiChatSessionUseCase) {}

  @Get('ai/sessions/:id')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ operationId: 'AiChatController_getSession', summary: 'Get a specific AI chat session' })
  @ApiParam({ name: 'id', type: Number, description: 'Session ID' })
  @ApiResponse({ status: 200, description: 'Session retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  getSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.operation.execute({ sessionId: id, userId: req.user.id });
  }
}
