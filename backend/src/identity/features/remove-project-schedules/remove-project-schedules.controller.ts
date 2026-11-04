import { Controller, Delete, Param, ParseIntPipe, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../public/auth.guard';
import { ProjectScopeGuard } from '../../public/project-scope.guard';
import { RequireScope } from '../../public/require-scope.decorator';
import { Scope } from '../../public/scopes';
import { RemoveProjectSchedulesUseCase } from './remove-project-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class RemoveProjectSchedulesController {
  constructor(private readonly operation: RemoveProjectSchedulesUseCase) {}
  @Delete('projects/:projectId/schedules/:id')
  @ApiOperation({ operationId: 'SchedulerController_removeProject', summary: undefined })
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  removeProject(@Param('projectId', ParseIntPipe) projectId: number, @Param('id', ParseUUIDPipe) id: string) { return this.operation.execute({ projectId, id }); }
}
