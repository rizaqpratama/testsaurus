import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import { AutomationRepairsController, AutomationRepairsWorkerController } from './automation-repairs.controller';
import { AutomationRepairsService } from './automation-repairs.service';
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
    TestRun,
    TestRunExecution,
    TestRunItem,
    AutomationRepairJob,
    AutomationRepairJobEvent,
    AutomationRepairSettingsEntity,
    AutomationRepairWorker,
    Project,
    TestSuiteWorkflow,
  ]), GithubModule],
  controllers: [AutomationRepairsController, AutomationRepairsWorkerController, AutomationRepairSettingsController],
  providers: [AutomationRepairsService, AutomationRepairWorkerTokenGuard, AutomationRepairSettingsService, AutomationRepairGithubClient, AutomationRepairPublisherService, IntegrationCredentialsCryptoService],
})
export class AutomationRepairsModule {}
