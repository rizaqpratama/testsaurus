import {
  Controller,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiOAuth2,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UserThrottlerGuard } from '../../../identity/public/user-throttler.guard';
import { UploadAiChatContextFileUseCase } from './upload-ai-chat-context-file.use-case';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class UploadAiChatContextFileController {
  constructor(private readonly operation: UploadAiChatContextFileUseCase) {}

  @Post('ai/sessions/:id/context-files')
  @ApiOperation({ operationId: 'AiChatController_uploadContextFile', summary: undefined })
  @RequireScope([Scope.AI_CHAT, Scope.READ_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.READ_TEST_CASES])
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  uploadContextFile(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: User },
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.operation.execute({ sessionId: id, userId: req.user.id, file });
  }
}
