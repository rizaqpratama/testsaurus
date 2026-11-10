import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListProjectBuildExclusionsUseCase } from './list-project-build-exclusions.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ListProjectBuildExclusionsController {
  constructor(private readonly operation: ListProjectBuildExclusionsUseCase) {}

  @Get('automation-failure-rate/build-exclusions')
  @ApiOperation({ operationId: 'AutomationReportingController_projectBuildExclusions', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  projectBuildExclusions(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
