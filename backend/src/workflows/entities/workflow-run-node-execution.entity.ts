import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('workflow_run_node_executions')
export class WorkflowRunNodeExecution {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  runId: number;

  @Column({ type: 'varchar', length: 128 })
  nodeKey: string;

  @Column({ type: 'varchar', length: 128, nullable: true })
  promptTemplateKey: string | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  promptVersionLabel: string | null;

  @Column({ type: 'text', nullable: true })
  resolvedPromptText: string | null;

  @Column({ type: 'jsonb', nullable: true })
  input: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  output: Record<string, unknown> | null;

  @Column({ type: 'int', nullable: true })
  latencyMs: number | null;

  @Column({ type: 'varchar', length: 16, default: 'completed' })
  outcome: 'completed' | 'failed';

  @CreateDateColumn()
  createdAt: Date;
}
