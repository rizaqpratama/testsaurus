import {
  Controller,
  Param,
  ParseIntPipe,
  Post,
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
import { RegenerateAiMessageUseCase } from './regenerate-ai-message.use-case';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class RegenerateAiMessageController {
  constructor(private readonly operation: RegenerateAiMessageUseCase) {}

  @Post('ai/messages/:id/regenerate')
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatMessage')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @ApiOperation({ operationId: 'AiChatController_regenerateMessage', summary: 'Regenerate an AI message response' })
  @ApiParam({ name: 'id', type: Number, description: 'Message ID' })
  @ApiResponse({ status: 200, description: 'Message regenerated successfully' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden - insufficient scope' })
  @ApiResponse({ status: 404, description: 'Message not found' })
  regenerateMessage(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
  ) {
    return this.operation.execute({ messageId: id, userId: req.user.id });
  }
}
