import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiGenerationModule } from '../ai-generation/ai-generation.module';
import { JiraModule } from '../jira/jira.module';
import { PromptTemplatesModule } from '../prompt-templates/prompt-templates.module';
import { WorkflowRun } from './entities/workflow-run.entity';
import { WorkflowRunEventEntity } from './entities/workflow-run-event.entity';
import { WorkflowRunNodeExecution } from './entities/workflow-run-node-execution.entity';
import { WorkflowDefinitionEntity } from './entities/workflow-definition.entity';
import { WorkflowNodeEntity } from './entities/workflow-node.entity';
import { WorkflowEdgeEntity } from './entities/workflow-edge.entity';
import { WorkflowNodePromptBindingEntity } from './entities/workflow-node-prompt-binding.entity';
import { WorkflowRunService } from './workflow-run.service';
import { WorkflowRegistryService } from './workflow-registry.service';
import { WorkflowMetadataService } from './workflow-metadata.service';
import { WorkflowsController } from './workflows.controller';
import { AiResponseGuardrailService } from '../common/services/ai-response-guardrail.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      WorkflowRun,
      WorkflowRunEventEntity,
      WorkflowRunNodeExecution,
      WorkflowDefinitionEntity,
      WorkflowNodeEntity,
      WorkflowEdgeEntity,
      WorkflowNodePromptBindingEntity,
    ]),
    forwardRef(() => AiGenerationModule),
    JiraModule,
    PromptTemplatesModule,
  ],
  providers: [WorkflowRunService, WorkflowRegistryService, WorkflowMetadataService, AiResponseGuardrailService],
  controllers: [WorkflowsController],
  exports: [WorkflowRunService, WorkflowRegistryService, WorkflowMetadataService, AiResponseGuardrailService],
})
export class WorkflowsModule {}
