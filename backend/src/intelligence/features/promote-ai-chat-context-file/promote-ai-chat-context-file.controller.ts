import {
  Body,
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
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UserThrottlerGuard } from '../../../identity/public/user-throttler.guard';
import { PromoteAiChatContextFileUseCase } from './promote-ai-chat-context-file.use-case';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class PromoteAiChatContextFileController {
  constructor(private readonly operation: PromoteAiChatContextFileUseCase) {}

  @Post('ai/sessions/:id/context-files/:fileId/promote')
  @ApiOperation({ operationId: 'AiChatController_promoteContextFile', summary: undefined })
  @RequireScope([Scope.AI_CHAT, Scope.WRITE_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.WRITE_TEST_CASES])
  promoteContextFile(
    @Param('id', ParseIntPipe) id: number,
    @Param('fileId', ParseIntPipe) fileId: number,
    @Req() req: { user: User },
    @Body() body: { name?: string; description?: string },
  ) {
    return this.operation.execute({ sessionId: id, fileId, userId: req.user.id, body });
  }
}
