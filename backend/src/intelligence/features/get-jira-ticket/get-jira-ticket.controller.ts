import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UserThrottlerGuard } from '../../../identity/public/user-throttler.guard';
import { GetJiraTicketUseCase } from './get-jira-ticket.use-case';

@ApiTags('AiGeneration')
@Controller()
@UseGuards(UserThrottlerGuard)
@Throttle({ default: { ttl: 60000, limit: 20 } })
export class GetJiraTicketController {
  constructor(private readonly operation: GetJiraTicketUseCase) {}

  @Get('projects/:projectId/jira/tickets/:ticketId')
  @ApiOperation({ operationId: 'AiGenerationController_getJiraTicket', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  getJiraTicket(@Param('ticketId') ticketId: string, @Req() req: any) {
    return this.operation.execute({ ticketId, userId: req.user?.id });
  }
}
