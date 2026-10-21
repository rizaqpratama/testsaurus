import { UsersModule } from '../users/users.module';
import {AutomationRepairOverviewService} from './automation-repair-overview.service';
import {AutomationRepairOverviewController} from './automation-repair-overview.controller';
import { AutomationRepairEvidenceSnapshotService } from './automation-repair-evidence-snapshot.service';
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
import { AutomationRepairPublishingCredentials } from './automation-repair-publishing-credentials.service';
import { AutomationRepairSettingsEntity, AutomationRepairWorker } from './automation-repair-settings.entity';
import { AutomationRepairSettingsService } from './automation-repair-settings.service';
import { AutomationRepairSettingsController } from './automation-repair-settings.controller';
import { AutomationRepairGithubClient } from './automation-repair-github.client';
import { AutomationRepairPublisherService } from './automation-repair-publisher.service';

@Module({
  imports: [TypeOrmModule.forFeature([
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
  ]), GithubModule, StorageModule, UsersModule],
  exports: [AutomationRepairsService],
  controllers: [AutomationRepairsController, AutomationRepairsWorkerController, AutomationRepairSettingsController,AutomationRepairOverviewController],
  providers: [ AutomationRepairOverviewService,AutomationRepairEvidenceSnapshotService,AutomationRepairEvidenceService, AutomationRepairWorkerPolicy, AutomationRepairsService, AutomationRepairWorkerTokenGuard, AutomationRepairSettingsService, AutomationRepairGithubClient, AutomationRepairPublisherService, AutomationRepairPublishingCredentials],
})
export class AutomationRepairsModule {}
