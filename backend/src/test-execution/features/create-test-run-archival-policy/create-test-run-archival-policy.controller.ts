import { Body, Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import type { CreateTestRunArchivalPolicyPayload } from '@testsaurus/shared';
import { CreateTestRunArchivalPolicyDto } from '../../domain/create-test-run-archival-policy.dto';
import { CreateTestRunArchivalPolicyUseCase } from './create-test-run-archival-policy.use-case';

@ApiTags('TestRunArchival')
@Controller('projects/:projectId/test-run-archival-policies')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class CreateTestRunArchivalPolicyController {
  constructor(private readonly operation: CreateTestRunArchivalPolicyUseCase) {}

  @Post()
  @ApiOperation({ operationId: 'TestRunArchivalController_create', summary: undefined })
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestRunArchivalPolicyDto,
  ) {
    return this.operation.execute({ projectId, payload: dto as CreateTestRunArchivalPolicyPayload });
  }
}
