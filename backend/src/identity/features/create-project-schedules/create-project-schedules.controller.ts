import { Body, Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateScheduleDto } from '../../../platform/public/create-schedule.dto';
import { AuthGuard } from '../../public/auth.guard';
import { ProjectScopeGuard } from '../../public/project-scope.guard';
import { RequireScope } from '../../public/require-scope.decorator';
import { Scope } from '../../public/scopes';
import { CreateProjectSchedulesUseCase } from './create-project-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class CreateProjectSchedulesController {
  constructor(private readonly operation: CreateProjectSchedulesUseCase) {}
  @Post('projects/:projectId/schedules')
  @ApiOperation({ operationId: 'SchedulerController_createProject' })
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  createProject(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: CreateScheduleDto) { return this.operation.execute({ projectId, dto }); }
}
