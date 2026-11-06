import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTestRunBuildExclusionsUseCase } from './list-test-run-build-exclusions.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ListTestRunBuildExclusionsController {
  constructor(private readonly operation: ListTestRunBuildExclusionsUseCase) {}

  @Get('automation-failure-rate/build-exclusions/:testRunId')
  @ApiOperation({ operationId: 'AutomationReportingController_buildExclusions', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  buildExclusions(@Param('projectId', ParseIntPipe) projectId: number, @Param('testRunId', ParseIntPipe) testRunId: number) {
    return this.operation.execute({ projectId, testRunId });
  }
}
