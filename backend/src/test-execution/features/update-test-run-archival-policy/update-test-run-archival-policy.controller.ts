import { Body, Controller, Param, ParseIntPipe, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import type { UpdateTestRunArchivalPolicyPayload } from '@testsaurus/shared';
import { UpdateTestRunArchivalPolicyDto } from './update-test-run-archival-policy.dto';
import { UpdateTestRunArchivalPolicyUseCase } from './update-test-run-archival-policy.use-case';

@ApiTags('TestRunArchival')
@Controller('projects/:projectId/test-run-archival-policies')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class UpdateTestRunArchivalPolicyController {
  constructor(private readonly operation: UpdateTestRunArchivalPolicyUseCase) {}

  @Patch(':id')
  @ApiOperation({ operationId: 'TestRunArchivalController_update', summary: undefined })
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTestRunArchivalPolicyDto,
  ) {
    return this.operation.execute({ projectId, id, payload: dto as UpdateTestRunArchivalPolicyPayload });
  }
}
