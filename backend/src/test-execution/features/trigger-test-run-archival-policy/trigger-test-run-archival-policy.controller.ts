import { Controller, Param, ParseIntPipe, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { TriggerTestRunArchivalPolicyUseCase } from './trigger-test-run-archival-policy.use-case';

@ApiTags('TestRunArchival')
@Controller('projects/:projectId/test-run-archival-policies')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class TriggerTestRunArchivalPolicyController {
  constructor(private readonly operation: TriggerTestRunArchivalPolicyUseCase) {}

  @Post(':id/trigger')
  @ApiOperation({ operationId: 'TestRunArchivalController_trigger', summary: undefined })
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  trigger(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operation.execute({ projectId, id });
  }
}
