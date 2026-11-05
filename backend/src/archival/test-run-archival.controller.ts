import { Body, Controller, Delete, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import type { CreateTestRunArchivalPolicyPayload, UpdateTestRunArchivalPolicyPayload } from '@testsaurus/shared';
import { AuthGuard } from '../identity/public/auth.guard';
import { ProjectScopeGuard } from '../identity/public/project-scope.guard';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { CreateTestRunArchivalPolicyDto } from './dto/create-test-run-archival-policy.dto';
import { UpdateTestRunArchivalPolicyDto } from './dto/update-test-run-archival-policy.dto';
import { TestRunArchivalService } from './test-run-archival.service';

@Controller('projects/:projectId/test-run-archival-policies')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class TestRunArchivalController {
  constructor(private readonly service: TestRunArchivalService) {}

  @Get()
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  list(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.list(projectId);
  }

  @Post()
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestRunArchivalPolicyDto,
  ) {
    return this.service.create(projectId, dto as CreateTestRunArchivalPolicyPayload);
  }

  @Patch(':id')
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTestRunArchivalPolicyDto,
  ) {
    return this.service.update(projectId, id, dto as UpdateTestRunArchivalPolicyPayload);
  }

  @Delete(':id')
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.remove(projectId, id);
  }

  @Post(':id/trigger')
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  trigger(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.trigger(projectId, id);
  }

  @Get(':id/executions')
  @RequireScope(Scope.MANAGE_TEST_RUN_ARCHIVAL)
  executions(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.executions(projectId, id);
  }
}
