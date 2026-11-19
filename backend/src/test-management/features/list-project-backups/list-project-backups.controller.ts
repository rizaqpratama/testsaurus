import { Controller, Get, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListProjectBackupsUseCase } from './list-project-backups.use-case';

@ApiTags('ProjectBackups')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ListProjectBackupsController {
  constructor(private readonly operation: ListProjectBackupsUseCase) {}

  @Get('backups')
  @ApiOperation({ operationId: 'ProjectBackupsController_list', summary: undefined })
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  list(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
