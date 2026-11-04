import { Controller, Get, Param, ParseIntPipe, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../public/auth.guard';
import { ProjectScopeGuard } from '../../public/project-scope.guard';
import { RequireScope } from '../../public/require-scope.decorator';
import { Scope } from '../../public/scopes';
import { ExecutionsProjectSchedulesUseCase } from './executions-project-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class ExecutionsProjectSchedulesController {
  constructor(private readonly operation: ExecutionsProjectSchedulesUseCase) {}
  @Get('projects/:projectId/schedules/:id/executions')
  @ApiOperation({ operationId: 'SchedulerController_executionsProject' })
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  executionsProject(@Param('projectId', ParseIntPipe) projectId: number, @Param('id', ParseUUIDPipe) id: string) { return this.operation.execute({ projectId, id }); }
}
