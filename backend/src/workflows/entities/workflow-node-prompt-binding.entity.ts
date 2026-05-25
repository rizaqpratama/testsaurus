import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('workflow_node_prompt_bindings')
export class WorkflowNodePromptBindingEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  workflowDefinitionId: number;

  @Column({ type: 'varchar', length: 128 })
  nodeKey: string;

  @Column({ type: 'varchar', length: 128 })
  promptTemplateKey: string;

  @CreateDateColumn()
  createdAt: Date;
}
