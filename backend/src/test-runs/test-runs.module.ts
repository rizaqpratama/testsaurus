import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestRunBambooBuild } from './test-run-bamboo-build.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { TestSuiteBambooPlan } from '../test-suites/test-suite-bamboo-plan.entity';
import { Project } from '../projects/project.entity';
import { TestRunsService } from './test-runs.service';
import { TestRunsController } from './test-runs.controller';
import { StorageModule } from '../storage/storage.module';
import { UploadUrlSignerService } from '../storage/upload-url-signer.service';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { JiraModule } from '../jira/jira.module';
import { UsersModule } from '../users/users.module';
import { GithubModule } from '../github/github.module';

@Module({
  imports: [TypeOrmModule.forFeature([TestRun, TestRunItem, TestRunArtifact, TestRunSnapshot, TestRunIngest, TestRunBambooBuild, TestCase, TestSuite, TestSuiteWorkflow, TestSuiteBambooPlan, Project]), StorageModule, AuditLogModule, JiraModule, UsersModule, GithubModule],
  controllers: [TestRunsController],
  providers: [TestRunsService, UploadUrlSignerService],
  exports: [TestRunsService],
})
export class TestRunsModule {}
