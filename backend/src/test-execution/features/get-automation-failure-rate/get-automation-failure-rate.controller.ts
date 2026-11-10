import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetAutomationFailureRateUseCase } from './get-automation-failure-rate.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class GetAutomationFailureRateController {
  constructor(private readonly operation: GetAutomationFailureRateUseCase) {}

  @Get('automation-failure-rate')
  @ApiOperation({ operationId: 'AutomationReportingController_quality', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  quality(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
