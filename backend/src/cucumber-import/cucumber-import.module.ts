import { TestManagementModule } from '../test-management/test-management.module';
// TEMPORARY — remove when Cucumber Studio migration is complete.

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Folder } from '../folders/folder.entity';
import { IdentityModule } from '../identity/identity.module';
import { TestCaseMetadata } from '../test-cases/test-case-metadata.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestCasesModule } from '../test-cases/test-cases.module';
import { TestSuite } from '../test-suites/test-suite.entity';
import { CucumberImportController } from './cucumber-import.controller';
import { CucumberImportService } from './cucumber-import.service';
import { CucumberMigrationSkip } from './cucumber-migration-skip.entity';

@Module({
  imports: [ConfigModule, TestCasesModule, IdentityModule, TestManagementModule, TypeOrmModule.forFeature([CucumberMigrationSkip, TestCaseMetadata, TestCase, Folder, TestSuite])],
  providers: [CucumberImportService],
  controllers: [CucumberImportController],
})
export class CucumberImportModule {}
