import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { WorkflowType } from './types/workflow.types';
import { WorkflowDefinitionEntity } from './entities/workflow-definition.entity';
import { WorkflowNodeEntity } from './entities/workflow-node.entity';
import { WorkflowEdgeEntity } from './entities/workflow-edge.entity';
import { WorkflowNodePromptBindingEntity } from './entities/workflow-node-prompt-binding.entity';

export interface WorkflowMetadataView {
  workflowType: WorkflowType;
  riskLevel: 'safe' | 'risky' | 'side_effect';
  entrypoints: string[];
  defaultPromptBlocks: string[];
  nodePromptBindings: Record<string, string>;
}

@Injectable()
export class WorkflowMetadataService {
  constructor(
    @InjectRepository(WorkflowDefinitionEntity)
    private readonly definitionRepo: Repository<WorkflowDefinitionEntity>,
    @InjectRepository(WorkflowNodeEntity)
    private readonly nodeRepo: Repository<WorkflowNodeEntity>,
    @InjectRepository(WorkflowEdgeEntity)
    private readonly edgeRepo: Repository<WorkflowEdgeEntity>,
    @InjectRepository(WorkflowNodePromptBindingEntity)
    private readonly bindingRepo: Repository<WorkflowNodePromptBindingEntity>,
  ) {}

  async getWorkflowMetadata(workflowType: WorkflowType): Promise<WorkflowMetadataView | null> {
    const definition = await this.definitionRepo.findOne({ where: { workflowType, isActive: true } });
    if (!definition) return null;

    const bindings = await this.bindingRepo.find({ where: { workflowDefinitionId: definition.id } });
    const nodePromptBindings: Record<string, string> = {};
    for (const b of bindings) nodePromptBindings[b.nodeKey] = b.promptTemplateKey;

    return {
      workflowType,
      riskLevel: definition.riskLevel,
      entrypoints: Array.isArray(definition.entrypoints) ? definition.entrypoints : [],
      defaultPromptBlocks: Array.isArray(definition.defaultPromptBlocks) ? definition.defaultPromptBlocks : [],
      nodePromptBindings,
    };
  }

  async findTemplateUsage(promptTemplateKey: string) {
    const bindings = await this.bindingRepo.find({ where: { promptTemplateKey } });
    if (!bindings.length) return [];

    const definitionIds = [...new Set(bindings.map((b) => b.workflowDefinitionId))];
    const definitions = await this.definitionRepo.findBy({ id: In(definitionIds) });
    const defById = new Map(definitions.map((d) => [d.id, d]));

    return bindings
      .map((b) => {
        const def = defById.get(b.workflowDefinitionId);
        if (!def) return null;
        return {
          workflowType: def.workflowType,
          nodeKey: b.nodeKey,
          promptTemplateKey: b.promptTemplateKey,
        };
      })
      .filter((v): v is { workflowType: string; nodeKey: string; promptTemplateKey: string } => !!v);
  }

  async getWorkflowGraph(workflowType: WorkflowType) {
    const definition = await this.definitionRepo.findOne({ where: { workflowType, isActive: true } });
    if (!definition) return null;
    const [nodes, edges, bindings] = await Promise.all([
      this.nodeRepo.find({ where: { workflowDefinitionId: definition.id } }),
      this.edgeRepo.find({ where: { workflowDefinitionId: definition.id } }),
      this.bindingRepo.find({ where: { workflowDefinitionId: definition.id } }),
    ]);
    return { definition, nodes, edges, bindings };
  }

  async listWorkflowGraphs() {
    const definitions = await this.definitionRepo.find({
      where: { isActive: true },
      order: { workflowType: 'ASC' },
    });

    return definitions.map((definition) => ({
      workflowType: definition.workflowType,
      riskLevel: definition.riskLevel,
      entrypoints: Array.isArray(definition.entrypoints) ? definition.entrypoints : [],
      defaultPromptBlocks: Array.isArray(definition.defaultPromptBlocks) ? definition.defaultPromptBlocks : [],
      versionLabel: definition.versionLabel,
      updatedAt: definition.updatedAt,
    }));
  }
}
