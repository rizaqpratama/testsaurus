import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('workflow_definitions')
export class WorkflowDefinitionEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 64, unique: true })
  workflowType: string;

  @Column({ type: 'varchar', length: 16, default: 'safe' })
  riskLevel: 'safe' | 'risky' | 'side_effect';

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  entrypoints: string[];

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  defaultPromptBlocks: string[];

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
