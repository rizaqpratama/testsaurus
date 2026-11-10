import { BadRequestException, Controller, Param, ParseIntPipe, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ValidateProjectBackupRestoreUseCase } from './validate-project-backup-restore.use-case';

@ApiTags('ProjectBackups')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ValidateProjectBackupRestoreController {
  constructor(private readonly operation: ValidateProjectBackupRestoreUseCase) {}

  @Post('restore/validate')
  @ApiOperation({ operationId: 'ProjectBackupsController_validate', summary: undefined })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  validate(
    @Param('projectId', ParseIntPipe) projectId: number,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Backup ZIP file is required');
    return this.operation.execute({ projectId, archive: file.buffer });
  }
}
