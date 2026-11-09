import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestCase } from './test-case.entity';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import { Folder } from '../folders/folder.entity';
import { TestCasesController } from './test-cases.controller';
import { TestCasesService } from './test-cases.service';
import { EmbeddingModule } from '../embedding/embedding.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { TestCaseTrashRemoval } from './test-case-trash-removal.entity';
import { TestCaseTrashController } from './test-case-trash.controller';
import { TestCaseTrashService } from './test-case-trash.service';
import { TestCaseTrashPurgeExecutor } from './test-case-trash-purge.executor';
import { TestCaseTrashPurgeScheduleBootstrapService } from './test-case-trash-purge-schedule-bootstrap.service';

@Module({
  imports: [TypeOrmModule.forFeature([TestCase, TestCaseMetadata, Tag, Folder, TestCaseTrashRemoval]), EmbeddingModule, AuditLogModule, SchedulerModule],
  controllers: [TestCasesController, TestCaseTrashController],
  providers: [TestCasesService, TestCaseTrashService, TestCaseTrashPurgeExecutor, TestCaseTrashPurgeScheduleBootstrapService],
  exports: [TestCasesService, TestCaseTrashService],
})
export class TestCasesModule {}
