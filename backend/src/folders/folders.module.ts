import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Folder } from './folder.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestCaseMetadata } from '../test-cases/test-case-metadata.entity';
import { FoldersController } from './folders.controller';
import { FoldersService } from './folders.service';
import { AuditLogModule } from '../audit-log/audit-log.module';

import { TestCasesModule } from '../test-cases/test-cases.module';

@Module({
  imports: [TypeOrmModule.forFeature([Folder, TestSuite, TestCase, TestCaseMetadata]), AuditLogModule, TestCasesModule],
  controllers: [FoldersController],
  providers: [FoldersService],
  exports: [FoldersService],
})
export class FoldersModule {}
