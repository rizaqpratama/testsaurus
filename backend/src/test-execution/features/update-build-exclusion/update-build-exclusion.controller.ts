import { Body, Controller, Param, ParseIntPipe, Put, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { UpdateBuildExclusionDto } from './update-build-exclusion.request';
import { UpdateBuildExclusionUseCase } from './update-build-exclusion.use-case';

@ApiTags('AutomationReporting')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class UpdateBuildExclusionController {
  constructor(private readonly operation: UpdateBuildExclusionUseCase) {}

  @Put('automation-failure-rate/build-exclusions/:executionId')
  @UseGuards(SuperAdminGuard)
  @ApiOperation({ operationId: 'AutomationReportingController_updateBuildExclusion', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  updateBuildExclusion(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('executionId', ParseIntPipe) executionId: number,
    @Body() input: UpdateBuildExclusionDto, @Req() req: any,
  ) {
    return this.operation.execute({ projectId, executionId, change: input, actor: req.user });
  }
}
