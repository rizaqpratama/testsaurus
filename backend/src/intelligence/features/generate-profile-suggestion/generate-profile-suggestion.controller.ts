import { Body, Controller, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UserThrottlerGuard } from '../../../identity/public/user-throttler.guard';
import { GenerateProfileSuggestionUseCase } from './generate-profile-suggestion.use-case';

@ApiTags('AiGeneration')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class GenerateProfileSuggestionController {
  constructor(private readonly operation: GenerateProfileSuggestionUseCase) {}

  @Post('projects/:projectId/ai/generate-profile-suggestion')
  @ApiOperation({ operationId: 'AiGenerationController_generateProfileSuggestion', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_CASES)
  generateProfileSuggestion(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
    @Body() body: { prompt: string; folderId?: number; modelCardId?: number },
  ) {
    return this.operation.execute({
      projectId,
      userId: req.user.id,
      prompt: body.prompt,
      folderId: body.folderId,
      modelCardId: body.modelCardId,
    });
  }
}
