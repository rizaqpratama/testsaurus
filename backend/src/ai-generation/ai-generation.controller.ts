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
import { UsersService } from '../users/users.service';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { UserThrottlerGuard } from '../common/guards/user-throttler.guard';

@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class AiGenerationController {
  constructor(
    private readonly aiService: AiGenerationService,
    private readonly jiraService: JiraService,
    private readonly usersService: UsersService,
  ) {}

  @Get('projects/:projectId/jira/tickets/:ticketId')
  @RequireScope(Scope.READ_TEST_CASES)
  async getJiraTicket(@Param('ticketId') ticketId: string, @Req() req: any) {
    const creds = await this.resolveJiraCreds(req.user?.id);
    return this.jiraService.getTicket(ticketId, creds);
  }

  @Post('projects/:projectId/ai/generate')
  @RequireScope(Scope.WRITE_TEST_CASES)
  generate(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: { acText: string; ticketRef?: string; profileId?: number; folderId?: number },
  ) {
    return this.aiService.generateFromAC({ projectId, acText: body.acText, ticketRef: body.ticketRef, profileId: body.profileId, folderId: body.folderId });
  }

  @Post('projects/:projectId/ai/generate-from-jira')
  @RequireScope(Scope.WRITE_TEST_CASES)
  async generateFromJira(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: { ticketId: string; profileId?: number },
    @Req() req: any,
  ) {
    const jiraCreds = await this.resolveJiraCreds(req.user?.id);
    return this.aiService.generateFromJira({ projectId, ticketId: body.ticketId, profileId: body.profileId, jiraCreds });
  }

  @Post('projects/:projectId/ai/generate-profile-suggestion')
  @RequireScope(Scope.WRITE_TEST_CASES)
  generateProfileSuggestion(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: { prompt: string; folderId?: number },
  ) {
    return this.aiService.generateProfileSuggestion({
      projectId,
      prompt: body.prompt,
      folderId: body.folderId,
    });
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private async resolveJiraCreds(
    userId?: number,
  ): Promise<{ token: string; baseUrl: string; userEmail?: string } | undefined> {
    if (!userId) return undefined;
    try {
      const user = await this.usersService.loadUserWithJiraToken(userId);
      if (user.jiraToken && user.jiraBaseUrl) {
        return { token: user.jiraToken, baseUrl: user.jiraBaseUrl, userEmail: user.email };
      }
    } catch {
      // user not found or no creds — fall through to env-var credentials
    }
    return undefined;
  }
}
