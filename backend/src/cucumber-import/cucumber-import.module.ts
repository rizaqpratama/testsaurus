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
import { UsersModule } from '../users/users.module';

@Module({
  imports: [ConfigModule, TestCasesModule, UsersModule, TypeOrmModule.forFeature([CucumberMigrationSkip, TestCaseMetadata, TestCase])],
  providers: [CucumberImportService],
  controllers: [CucumberImportController],
})
export class CucumberImportModule {}
