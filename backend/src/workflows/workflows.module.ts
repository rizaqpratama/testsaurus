import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiGenerationModule } from '../ai-generation/ai-generation.module';
import { JiraModule } from '../jira/jira.module';
import { PromptTemplatesModule } from '../prompt-templates/prompt-templates.module';
import { WorkflowRun } from './entities/workflow-run.entity';
import { WorkflowRunEventEntity } from './entities/workflow-run-event.entity';
import { WorkflowRunNodeExecution } from './entities/workflow-run-node-execution.entity';
import { WorkflowRunService } from './workflow-run.service';
import { WorkflowRegistryService } from './workflow-registry.service';
import { WorkflowsController } from './workflows.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([WorkflowRun, WorkflowRunEventEntity, WorkflowRunNodeExecution]),
    forwardRef(() => AiGenerationModule),
    JiraModule,
    PromptTemplatesModule,
  ],
  providers: [WorkflowRunService, WorkflowRegistryService],
  controllers: [WorkflowsController],
  exports: [WorkflowRunService, WorkflowRegistryService],
})
export class WorkflowsModule {}
