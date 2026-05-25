import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PromptVersion } from './prompt-version.entity';
import { PromptBlock } from './prompt-block.entity';
import { PromptTemplatesService } from './prompt-templates.service';
import { PromptTemplatesController } from './prompt-templates.controller';
import { WorkflowDefinitionEntity } from '../workflows/entities/workflow-definition.entity';
import { WorkflowNodePromptBindingEntity } from '../workflows/entities/workflow-node-prompt-binding.entity';

@Module({
  imports: [TypeOrmModule.forFeature([PromptVersion, PromptBlock, WorkflowDefinitionEntity, WorkflowNodePromptBindingEntity])],
  providers: [PromptTemplatesService],
  controllers: [PromptTemplatesController],
  exports: [PromptTemplatesService],
})
export class PromptTemplatesModule {}
