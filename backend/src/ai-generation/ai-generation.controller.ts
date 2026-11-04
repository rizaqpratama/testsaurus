import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Req,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AiGenerationService } from './ai-generation.service';
import { JiraService } from '../jira/jira.service';
import { IdentityFacade } from '../identity/public/identity.facade';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../common/scopes';
import { UserThrottlerGuard } from '../identity/public/user-throttler.guard';
import { IdentityPrincipal as User } from '../identity/public/identity.types';

@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class AiGenerationController {
  constructor(
    private readonly aiService: AiGenerationService,
    private readonly jiraService: JiraService,
    private readonly usersService: IdentityFacade,
  ) {}

  @Get('projects/:projectId/jira/tickets/:ticketId')
  @RequireScope(Scope.READ_TEST_CASES)
  async getJiraTicket(@Param('ticketId') ticketId: string, @Req() req: any) {
    const creds = await this.resolveJiraCreds(req.user?.id);
    return this.jiraService.getTicket(ticketId, creds);
  }

  @Post('projects/:projectId/ai/generate-profile-suggestion')
  @RequireScope(Scope.WRITE_TEST_CASES)
  generateProfileSuggestion(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
    @Body() body: { prompt: string; folderId?: number; modelCardId?: number },
  ) {
    return this.aiService.generateProfileSuggestion({
      projectId,
      userId: req.user.id,
      prompt: body.prompt,
      folderId: body.folderId,
      modelCardId: body.modelCardId,
    });
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private async resolveJiraCreds(
    userId?: number,
  ): Promise<{ token: string; userEmail?: string } | undefined> {
    if (!userId) return undefined;
    try {
      const creds = await this.usersService.resolveJiraCredentials(userId);
      if (creds) {
        return { token: creds.token, userEmail: creds.userEmail };
      }
    } catch {
      // user not found or no creds — fall through to env-var credentials
    }
    return undefined;
  }
}
