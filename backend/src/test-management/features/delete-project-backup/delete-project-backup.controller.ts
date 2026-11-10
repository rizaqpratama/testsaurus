import { Controller, Delete, Param, ParseIntPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteProjectBackupUseCase } from './delete-project-backup.use-case';

@ApiTags('ProjectBackups')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class DeleteProjectBackupController {
  constructor(private readonly operation: DeleteProjectBackupUseCase) {}

  @Delete('backups/:backupId')
  @ApiOperation({ operationId: 'ProjectBackupsController_remove', summary: undefined })
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('backupId', ParseIntPipe) backupId: number,
  ) {
    return this.operation.execute({ projectId, backupId });
  }
}
