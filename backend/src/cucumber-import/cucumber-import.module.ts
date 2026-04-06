// TEMPORARY — remove when Cucumber Studio migration is complete.

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CucumberImportService } from './cucumber-import.service';
import { CucumberImportController } from './cucumber-import.controller';
import { TestCasesModule } from '../test-cases/test-cases.module';

@Module({
  imports: [ConfigModule, TestCasesModule],
  providers: [CucumberImportService],
  controllers: [CucumberImportController],
})
export class CucumberImportModule {}
