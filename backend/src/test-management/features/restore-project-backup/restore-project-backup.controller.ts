import { BadRequestException, Controller, Param, ParseIntPipe, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { RestoreProjectBackupUseCase } from './restore-project-backup.use-case';

@ApiTags('ProjectBackups')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class RestoreProjectBackupController {
  constructor(private readonly operation: RestoreProjectBackupUseCase) {}

  @Post('restore')
  @ApiOperation({ operationId: 'ProjectBackupsController_restore', summary: undefined })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  @RequireScope(Scope.RESTORE_PROJECT_BACKUPS)
  restore(
    @Req() req: { user: User },
    @Param('projectId', ParseIntPipe) projectId: number,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Backup ZIP file is required');
    return this.operation.execute({ projectId, archive: file.buffer, actorUserId: req.user?.id ?? null });
  }
}
