import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { Response } from 'express';
import { ProjectBackupsService } from './project-backups.service';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';

@Controller('projects/:projectId')
@UseGuards(SuperAdminGuard)
export class ProjectBackupsController {
  constructor(private readonly service: ProjectBackupsService) {}

  @Get('backups')
  list(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.list(projectId);
  }

  @Post('backups')
  create(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.createBackup(projectId, 'manual');
  }

  @Delete('backups/:backupId')
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('backupId', ParseIntPipe) backupId: number,
  ) {
    return this.service.remove(projectId, backupId);
  }

  @Get('backups/:backupId/download')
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
  validate(
    @Param('projectId', ParseIntPipe) projectId: number,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Backup ZIP file is required');
    return this.service.validateRestore(projectId, file.buffer);
  }

  @Post('restore')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage() }))
  restore(
    @Param('projectId', ParseIntPipe) projectId: number,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException('Backup ZIP file is required');
    return this.service.restore(projectId, file.buffer);
  }
}
