import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type ReportGenerationState = 'queued' | 'processing' | 'ready' | 'failed' | 'superseded';

@Entity('test_run_report_generations')
@Index('IDX_test_run_report_generations_queue', ['status', 'nextAttemptAt'])
@Index('IDX_test_run_report_generations_source', ['sourceId', 'parserVersion'])
@Index('IDX_test_run_report_generations_execution', ['testRunExecutionId', 'createdAt'])
export class TestRunReportGeneration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  sourceId: string;

  @Column({ type: 'integer' })
  testRunId: number;

  @Column({ type: 'integer' })
  testRunExecutionId: number;

  @Column({ type: 'uuid' })
  attemptId: string;

  @Column({ type: 'integer', default: 1 })
  parserVersion: number;

  @Column({ type: 'varchar', length: 20, default: 'queued' })
  status: ReportGenerationState;

  @Column({ type: 'integer', default: 0 })
  attemptCount: number;

  @Column({ type: 'integer', default: 0 })
  progressCompleted: number;

  @Column({ type: 'integer', nullable: true })
  progressTotal: number | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  failureCode: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  diagnostics: string[];

  @Column({ type: 'timestamp', default: () => 'now()' })
  nextAttemptAt: Date;

  @Column({ type: 'uuid', nullable: true })
  leaseToken: string | null;

  @Column({ type: 'timestamp', nullable: true })
  leaseExpiresAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  heartbeatAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  lastAttemptAt: Date | null;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
