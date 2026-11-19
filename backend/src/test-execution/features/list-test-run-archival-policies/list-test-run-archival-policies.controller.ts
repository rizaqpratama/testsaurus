import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTestRunArchivalPoliciesUseCase } from './list-test-run-archival-policies.use-case';

@ApiTags('TestRunArchival')
@Controller('projects/:projectId/test-run-archival-policies')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ListTestRunArchivalPoliciesController {
  constructor(private readonly operation: ListTestRunArchivalPoliciesUseCase) {}

  @Get()
  @ApiOperation({ operationId: 'TestRunArchivalController_list', summary: undefined })
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  list(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
