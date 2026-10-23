import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('test_run_report_cleanup_tasks')
@Index('IDX_test_run_report_cleanup_queue', ['nextAttemptAt', 'leaseExpiresAt'])
export class TestRunReportCleanupTask {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'text' })
  storageKey: string;

  @Column({ type: 'integer', default: 0 })
  attemptCount: number;

  @Column({ type: 'timestamp', default: () => 'now()' })
  nextAttemptAt: Date;

  @Column({ type: 'uuid', nullable: true })
  leaseToken: string | null;

  @Column({ type: 'timestamp', nullable: true })
  leaseExpiresAt: Date | null;

  @Column({ type: 'text', nullable: true })
  lastErrorCode: string | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;
}
