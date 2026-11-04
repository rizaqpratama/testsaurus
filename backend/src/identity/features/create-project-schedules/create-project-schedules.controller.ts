import { Schedule } from '../../../platform/public/scheduler-response.dto';
import { Body, Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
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
  @ApiResponse({ status: 201, type: Schedule, isArray: false })
  @ApiOperation({ operationId: 'SchedulerController_createProject', summary: undefined })
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  createProject(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: CreateScheduleDto) { return this.operation.execute({ projectId, dto }); }
}
