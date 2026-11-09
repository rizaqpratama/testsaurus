import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageModule } from '../../platform/public/storage.module';
import { TestManagementModule } from '../test-management.module';
import { ProjectBackupExecutor } from './project-backup-executor';
import { ProjectBackup } from '../domain/project-backup.entity';
import { ProjectBackupsController } from '../features/manage-project-backups/manage-project-backups.controller';
import { ProjectBackupsService } from './project-backups.service';

@Module({
  imports: [
    TestManagementModule,
    TypeOrmModule.forFeature([ProjectBackup]),
    StorageModule,
  ],
  controllers: [ProjectBackupsController],
  providers: [ProjectBackupsService, ProjectBackupExecutor],
  exports: [ProjectBackupsService],
})
export class ProjectBackupsModule {}
