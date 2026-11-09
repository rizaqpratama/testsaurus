import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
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
import { PatchAiChatSessionDto } from '../../domain/chat/dto/patch-ai-chat-session.dto';
import { UpdateAiChatSessionUseCase } from './update-ai-chat-session.use-case';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class UpdateAiChatSessionController {
  constructor(private readonly operation: UpdateAiChatSessionUseCase) {}

  @Patch('ai/sessions/:id')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ operationId: 'AiChatController_patchSession', summary: 'Update an AI chat session (rename, archive, etc.)' })
  @ApiParam({ name: 'id', type: Number, description: 'Session ID' })
  @ApiResponse({ status: 200, description: 'Session updated successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Session not found' })
  patchSession(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @Body() body: PatchAiChatSessionDto,
  ) {
    return this.operation.execute({ sessionId: id, userId: req.user.id, body });
  }
}
