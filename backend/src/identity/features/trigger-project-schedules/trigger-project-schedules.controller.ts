import { ScheduleExecution } from '../../../platform/public/scheduler-response.dto';
import { Controller, Param, ParseIntPipe, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../public/auth.guard';
import { ProjectScopeGuard } from '../../public/project-scope.guard';
import { RequireScope } from '../../public/require-scope.decorator';
import { Scope } from '../../public/scopes';
import { TriggerProjectSchedulesUseCase } from './trigger-project-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class TriggerProjectSchedulesController {
  constructor(private readonly operation: TriggerProjectSchedulesUseCase) {}
  @Post('projects/:projectId/schedules/:id/trigger')
  @ApiResponse({ status: 201, type: ScheduleExecution, isArray: false })
  @ApiOperation({ operationId: 'SchedulerController_triggerProject', summary: undefined })
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  triggerProject(@Param('projectId', ParseIntPipe) projectId: number, @Param('id', ParseUUIDPipe) id: string) { return this.operation.execute({ projectId, id }); }
}
