import { Controller, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateProjectBackupUseCase } from './create-project-backup.use-case';

@ApiTags('ProjectBackups')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class CreateProjectBackupController {
  constructor(private readonly operation: CreateProjectBackupUseCase) {}

  @Post('backups')
  @ApiOperation({ operationId: 'ProjectBackupsController_create', summary: undefined })
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  create(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
