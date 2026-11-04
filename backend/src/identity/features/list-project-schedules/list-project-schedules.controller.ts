import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../public/auth.guard';
import { ProjectScopeGuard } from '../../public/project-scope.guard';
import { RequireScope } from '../../public/require-scope.decorator';
import { Scope } from '../../public/scopes';
import { ListProjectSchedulesUseCase } from './list-project-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class ListProjectSchedulesController {
  constructor(private readonly operation: ListProjectSchedulesUseCase) {}
  @Get('projects/:projectId/schedules')
  @ApiOperation({ operationId: 'SchedulerController_listProject' })
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  listProject(@Param('projectId', ParseIntPipe) projectId: number) { return this.operation.execute({ projectId }); }
}
