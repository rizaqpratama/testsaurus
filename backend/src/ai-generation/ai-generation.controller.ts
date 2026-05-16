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
import { User } from '../users/user.entity';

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
    @Req() req: { user: User },
    @Body() body: { acText: string; ticketRef?: string; profileId?: number; folderId?: number; modelCardId?: number },
  ) {
    return this.aiService.generateFromAC({
      projectId,
      userId: req.user.id,
      acText: body.acText,
      ticketRef: body.ticketRef,
      profileId: body.profileId,
      folderId: body.folderId,
      modelCardId: body.modelCardId,
    });
  }

  @Post('projects/:projectId/ai/generate-from-jira')
  @RequireScope(Scope.WRITE_TEST_CASES)
  async generateFromJira(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: { ticketId: string; profileId?: number; modelCardId?: number },
    @Req() req: { user: User },
  ) {
    const jiraCreds = await this.resolveJiraCreds(req.user?.id);
    return this.aiService.generateFromJira({
      projectId,
      userId: req.user.id,
      ticketId: body.ticketId,
      profileId: body.profileId,
      modelCardId: body.modelCardId,
      jiraCreds,
    });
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
