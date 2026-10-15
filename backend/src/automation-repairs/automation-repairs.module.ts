import { AutomationRepairContextController } from './automation-repair-context.controller';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';
import { AutomationRepairContextService } from './automation-repair-context.service';
import { AutomationRepairReviewService } from './automation-repair-review.service';
import { AutomationRepairReview, AutomationRepairExpectation } from './automation-repair-review.entity';
import { UsersModule } from '../users/users.module';
import { AutomationRepairSchedulerService } from './automation-repair-scheduler.service';
import { AutomationRepairEvidenceService } from './automation-repair-evidence.service';
import { StorageModule } from '../storage/storage.module';
import { TestRunArtifact } from '../test-runs/test-run-artifact.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import { AutomationRepairsController, AutomationRepairsWorkerController } from './automation-repairs.controller';
import { AutomationRepairsService } from './automation-repairs.service';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import { AutomationRepairWorkerPolicy } from './automation-repair-worker-policy';
import { AutomationRepairWorkerTokenGuard } from './automation-repair-worker-token.guard';
import { GithubModule } from '../github/github.module';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { Project } from '../projects/project.entity';
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';
import { AutomationRepairSettingsEntity, AutomationRepairWorker } from './automation-repair-settings.entity';
import { AutomationRepairSettingsService } from './automation-repair-settings.service';
import { AutomationRepairSettingsController } from './automation-repair-settings.controller';
import { AutomationRepairGithubClient } from './automation-repair-github.client';
import { AutomationRepairPublisherService } from './automation-repair-publisher.service';

@Module({
  imports: [TypeOrmModule.forFeature([
    AutomationRepairReview, AutomationRepairExpectation,
    TestRun,
    TestRunExecution,
    TestRunItem,
    TestRunArtifact,
    AutomationRepairJob,
    AutomationRepairAttempt,
    AutomationRepairJobEvent,
    AutomationRepairSettingsEntity,
    AutomationRepairWorker,
    Project,
    TestSuiteWorkflow,
  ]), ProductKnowledgeModule, GithubModule, StorageModule, UsersModule],
  controllers: [AutomationRepairContextController, AutomationRepairsController, AutomationRepairsWorkerController, AutomationRepairSettingsController],
  providers: [AutomationRepairContextService, AutomationRepairReviewService, AutomationRepairSchedulerService, AutomationRepairEvidenceService, AutomationRepairWorkerPolicy, AutomationRepairsService, AutomationRepairWorkerTokenGuard, AutomationRepairSettingsService, AutomationRepairGithubClient, AutomationRepairPublisherService, IntegrationCredentialsCryptoService],
})
export class AutomationRepairsModule {}
