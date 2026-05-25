import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('workflow_edges')
export class WorkflowEdgeEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  workflowDefinitionId: number;

  @Column({ type: 'varchar', length: 128 })
  fromNodeKey: string;

  @Column({ type: 'varchar', length: 128 })
  toNodeKey: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  condition: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
