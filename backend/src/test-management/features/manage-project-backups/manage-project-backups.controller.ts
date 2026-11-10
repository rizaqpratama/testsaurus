import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { AuthGuard } from '../../../identity/public/auth.guard';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { ProjectScopeGuard } from '../../../identity/public/project-scope.guard';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ProjectBackupsService } from '../../backup/project-backups.service';

@Controller('projects/:projectId')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class ProjectBackupsController {
  constructor(private readonly service: ProjectBackupsService) {}

  @Get('backups')
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  list(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.list(projectId);
  }

  @Post('backups')
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  create(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.createBackup(projectId, 'manual');
  }

  @Delete('backups/:backupId')
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('backupId', ParseIntPipe) backupId: number,
  ) {
    return this.service.remove(projectId, backupId);
  }

  @Get('backups/:backupId/download')
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  async download(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('backupId', ParseIntPipe) backupId: number,
    @Res() res: Response,
  ) {
    const { backup, stream, contentLength } = await this.service.getDownload(projectId, backupId);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${backup.filename}"`);
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    stream.pipe(res);
  }

  @Post('restore/validate')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  validate(
    @Param('projectId', ParseIntPipe) projectId: number,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Backup ZIP file is required');
    return this.service.validateRestore(projectId, file.buffer);
  }

  @Post('restore')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  @RequireScope(Scope.RESTORE_PROJECT_BACKUPS)
  restore(
    @Req() req: { user: User },
    @Param('projectId', ParseIntPipe) projectId: number,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Backup ZIP file is required');
    return this.service.restore(projectId, file.buffer, req.user?.id ?? null);
  }
}
