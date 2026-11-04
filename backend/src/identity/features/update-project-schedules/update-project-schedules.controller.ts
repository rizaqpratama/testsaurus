import { Body, Controller, Param, ParseIntPipe, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UpdateScheduleDto } from '../../../platform/public/update-schedule.dto';
import { AuthGuard } from '../../public/auth.guard';
import { ProjectScopeGuard } from '../../public/project-scope.guard';
import { RequireScope } from '../../public/require-scope.decorator';
import { Scope } from '../../public/scopes';
import { UpdateProjectSchedulesUseCase } from './update-project-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class UpdateProjectSchedulesController {
  constructor(private readonly operation: UpdateProjectSchedulesUseCase) {}
  @Patch('projects/:projectId/schedules/:id')
  @ApiOperation({ operationId: 'SchedulerController_updateProject' })
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  updateProject(@Param('projectId', ParseIntPipe) projectId: number, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateScheduleDto) { return this.operation.execute({ projectId, id, dto }); }
}
