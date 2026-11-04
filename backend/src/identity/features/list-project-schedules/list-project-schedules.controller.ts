import { Schedule } from '../../../platform/public/scheduler-response.dto';
import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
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
  @ApiResponse({ status: 200, type: Schedule, isArray: true })
  @ApiOperation({ operationId: 'SchedulerController_listProject', summary: undefined })
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  listProject(@Param('projectId', ParseIntPipe) projectId: number) { return this.operation.execute({ projectId }); }
}
