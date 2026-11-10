import {
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseIntPipe,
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
import { DeleteAiChatContextFileUseCase } from './delete-ai-chat-context-file.use-case';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class DeleteAiChatContextFileController {
  constructor(private readonly operation: DeleteAiChatContextFileUseCase) {}

  @Delete('ai/sessions/:id/context-files/:fileId')
  @ApiOperation({ operationId: 'AiChatController_deleteContextFile', summary: undefined })
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @HttpCode(204)
  async deleteContextFile(
    @Param('id', ParseIntPipe) id: number,
    @Param('fileId', ParseIntPipe) fileId: number,
    @Req() req: { user: User },
  ) {
    await this.operation.execute({ sessionId: id, fileId, userId: req.user.id });
  }
}
