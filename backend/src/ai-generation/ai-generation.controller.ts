import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  ParseIntPipe,
} from '@nestjs/common';
import { AiGenerationService } from './ai-generation.service';
import { JiraService } from '../jira/jira.service';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';

@Controller()
export class AiGenerationController {
  constructor(
    private readonly aiService: AiGenerationService,
    private readonly jiraService: JiraService,
  ) {}

  @Get('projects/:projectId/jira/tickets/:ticketId')
  @RequireScope(Scope.READ_TEST_CASES)
  getJiraTicket(@Param('ticketId') ticketId: string) {
    return this.jiraService.getTicket(ticketId);
  }

  @Post('projects/:projectId/ai/generate')
  @RequireScope(Scope.WRITE_TEST_CASES)
  generate(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: { acText: string; ticketRef?: string; profileId?: number },
  ) {
    return this.aiService.generateFromAC({ projectId, acText: body.acText, ticketRef: body.ticketRef, profileId: body.profileId });
  }

  @Post('projects/:projectId/ai/generate-from-jira')
  @RequireScope(Scope.WRITE_TEST_CASES)
  generateFromJira(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() body: { ticketId: string; profileId?: number },
  ) {
    return this.aiService.generateFromJira({ projectId, ticketId: body.ticketId, profileId: body.profileId });
  }
}
