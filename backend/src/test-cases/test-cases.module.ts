import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { Folder } from '../folders/folder.entity';
import { IdentityModule } from '../identity/identity.module';
import { Tag } from '../tags/tag.entity';
import { TestManagementModule } from '../test-management/test-management.module';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { TestCase } from './test-case.entity';
import { TestCasesController } from './test-cases.controller';
import { TestCasesService } from './test-cases.service';

@Module({
  imports: [IdentityModule, TypeOrmModule.forFeature([TestCase, TestCaseMetadata, Tag, Folder]), TestManagementModule, AuditLogModule],
  controllers: [TestCasesController],
  providers: [TestCasesService],
  exports: [TestCasesService],
})
export class TestCasesModule {}
