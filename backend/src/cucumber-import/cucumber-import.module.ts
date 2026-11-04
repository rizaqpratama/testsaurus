// TEMPORARY — remove when Cucumber Studio migration is complete.

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CucumberImportService } from './cucumber-import.service';
import { CucumberImportController } from './cucumber-import.controller';
import { TestCasesModule } from '../test-cases/test-cases.module';
import { CucumberMigrationSkip } from './cucumber-migration-skip.entity';
import { TestCaseMetadata } from '../test-cases/test-case-metadata.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { IdentityModule } from '../identity/identity.module';
import { TestSuitesModule } from '../test-suites/test-suites.module';
import { FoldersModule } from '../folders/folders.module';
import { Folder } from '../folders/folder.entity';
import { TestSuite } from '../test-suites/test-suite.entity';

@Module({
  imports: [ConfigModule, TestCasesModule, IdentityModule, TestSuitesModule, FoldersModule, TypeOrmModule.forFeature([CucumberMigrationSkip, TestCaseMetadata, TestCase, Folder, TestSuite])],
  providers: [CucumberImportService],
  controllers: [CucumberImportController],
})
export class CucumberImportModule {}
