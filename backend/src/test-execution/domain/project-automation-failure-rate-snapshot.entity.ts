import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Project } from '../../test-management/domain/project.entity';

@Entity('project_automation_failure_rate_snapshots')
@Index(['projectId', 'calculatedAt'])
export class ProjectAutomationFailureRateSnapshot {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column({ type: 'int' })
  selectedRunCount: number;

  @Column({ type: 'int' })
  contributingRunCount: number;

  @Column({ type: 'int' })
  executedCount: number;

  @Column({ type: 'int' })
  failedCount: number;

  @Column({ type: 'int' })
  errorCount: number;

  @Column({ type: 'decimal', precision: 7, scale: 4, nullable: true })
  failureRate: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  calculatedAt: Date;
}
