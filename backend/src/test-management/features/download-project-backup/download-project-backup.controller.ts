import { Controller, Get, Param, ParseIntPipe, Res, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DownloadProjectBackupUseCase } from './download-project-backup.use-case';

@ApiTags('ProjectBackups')
@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class DownloadProjectBackupController {
  constructor(private readonly operation: DownloadProjectBackupUseCase) {}

  @Get('backups/:backupId/download')
  @ApiOperation({ operationId: 'ProjectBackupsController_download', summary: undefined })
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  async download(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('backupId', ParseIntPipe) backupId: number,
    @Res() res: Response,
  ) {
    const { backup, stream, contentLength } = await this.operation.execute({ projectId, backupId });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${backup.filename}"`);
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    stream.pipe(res);
  }
}
