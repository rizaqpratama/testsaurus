import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('workflow_nodes')
export class WorkflowNodeEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  workflowDefinitionId: number;

  @Column({ type: 'varchar', length: 128 })
  nodeKey: string;

  @Column({ type: 'varchar', length: 32 })
  nodeType: 'llm' | 'tool' | 'router' | 'guard';

  @Column({ type: 'jsonb', nullable: true })
  inputContract: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  outputContract: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;
}
