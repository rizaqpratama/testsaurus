import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { TestRunReportGenerationStatus } from '@testsaurus/shared';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunReportSource } from './test-run-report-source.entity';

@Entity('test_run_report_generations')
@Index(['testRunExecutionId', 'revision'], { unique: true })
export class TestRunReportGeneration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  testRunExecutionId: number;

  @ManyToOne(() => TestRunExecution, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunExecutionId' })
  testRunExecution: TestRunExecution;

  @Column({ type: 'uuid' })
  sourceId: string;

  @ManyToOne(() => TestRunReportSource, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sourceId' })
  source: TestRunReportSource;

  @Column({ type: 'int' })
  revision: number;

  @Column({ type: 'text' })
  status: TestRunReportGenerationStatus;

  @Column({ type: 'uuid', nullable: true })
  claimToken: string | null;

  @Column({ type: 'int', default: 0 })
  attemptCount: number;

  @Column({ type: 'text', nullable: true })
  errorSummary: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  environment: Record<string, string> | null;

  @Column({ type: 'jsonb', nullable: true })
  executor: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  overviewCache: Record<string, unknown> | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
