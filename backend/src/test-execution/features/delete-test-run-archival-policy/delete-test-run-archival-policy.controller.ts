import { Controller, Delete, Param, ParseIntPipe, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteTestRunArchivalPolicyUseCase } from './delete-test-run-archival-policy.use-case';

@ApiTags('TestRunArchival')
@Controller('projects/:projectId/test-run-archival-policies')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class DeleteTestRunArchivalPolicyController {
  constructor(private readonly operation: DeleteTestRunArchivalPolicyUseCase) {}

  @Delete(':id')
  @ApiOperation({ operationId: 'TestRunArchivalController_remove', summary: undefined })
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.operation.execute({ projectId, id });
  }
}
