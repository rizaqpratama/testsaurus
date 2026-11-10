import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ProjectAutomationFailureRateSnapshot } from './project-automation-failure-rate-snapshot.entity';

@Entity('project_automation_failure_rate_snapshot_sources')
@Index(['snapshotId'])
export class ProjectAutomationFailureRateSnapshotSource {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  snapshotId: number;

  @ManyToOne(() => ProjectAutomationFailureRateSnapshot, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'snapshotId' })
  snapshot: ProjectAutomationFailureRateSnapshot;

  @Column()
  testRunId: number;

  @Column()
  testRunName: string;

  @Column()
  executionId: number;

  @Column()
  executionIndex: number;

  @Column({ type: 'timestamp' })
  finishedAt: Date;

  @Column({ type: 'int' })
  executedCount: number;

  @Column({ type: 'int' })
  failedCount: number;

  @Column({ type: 'int' })
  errorCount: number;

  @Column({ type: 'decimal', precision: 7, scale: 4 })
  failureRate: string;
}
