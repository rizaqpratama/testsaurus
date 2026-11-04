import { IdentityModule } from '../identity/identity.module';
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

@Module({
  imports: [IdentityModule, TypeOrmModule.forFeature([TestCase, TestCaseMetadata, Tag, Folder]), EmbeddingModule, AuditLogModule],
  controllers: [TestCasesController],
  providers: [TestCasesService],
  exports: [TestCasesService],
})
export class TestCasesModule {}
