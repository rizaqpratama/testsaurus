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
  ApiBody,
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
import { GenerateFromJiraSubgraphUseCase } from './generate-from-jira-subgraph.use-case';

@ApiTags('AI Chat')
@ApiBearerAuth()
@ApiSecurity('api-key')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class GenerateFromJiraSubgraphController {
  constructor(private readonly operation: GenerateFromJiraSubgraphUseCase) {}

  @Post('projects/:projectId/ai/generate-from-jira-subgraph')
  @RequireScope([Scope.AI_CHAT, Scope.WRITE_TEST_CASES], 'AiChatSession')
  @ApiOAuth2([Scope.AI_CHAT, Scope.WRITE_TEST_CASES])
  @ApiOperation({ operationId: 'AiChatController_generateFromJiraSubgraph', summary: 'Generate test case proposals from Jira using chat Jira subgraph (non-SSE)' })
  @ApiParam({ name: 'projectId', type: Number, description: 'Project ID' })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        ticketId: { type: 'string', description: 'Jira ticket ID (e.g., PROJ-123)' },
        folderId: { type: 'number', description: 'Optional target folder ID' },
        profileId: { type: 'number', description: 'Optional generation profile ID' },
      },
      required: ['ticketId'],
    },
  })
  @ApiResponse({ status: 201, description: 'Generated proposals and quality payload' })
  generateFromJiraSubgraph(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
    @Body() body: { ticketId: string; folderId?: number; profileId?: number },
  ) {
    return this.operation.execute({ projectId, userId: req.user.id, body });
  }
}
