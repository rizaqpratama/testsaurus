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
import { TestRun } from '../test-runs/test-run.entity';

@Entity('test_run_report_sources')
@Index('UQ_test_run_report_sources_revision', ['testRunExecutionId', 'attemptId', 'githubRunAttempt', 'digest'], { unique: true })
@Index('IDX_test_run_report_sources_run', ['testRunId'])
export class TestRunReportSource {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'integer' })
  testRunId: number;

  @ManyToOne(() => TestRun, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @Column({ type: 'integer' })
  testRunExecutionId: number;

  @Column({ type: 'uuid' })
  attemptId: string;

  @Column({ type: 'varchar', length: 64 })
  digest: string;

  @Column({ type: 'text' })
  storageKey: string;

  @Column({ type: 'integer', default: 1 })
  githubRunAttempt: number;

  @Column({ type: 'boolean', default: false })
  hasAllure: boolean;

  @Column({ type: 'integer', default: 1 })
  manifestVersion: number;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  entryInventory: Array<{ path: string; compressedSize: number; uncompressedSize: number }>;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  diagnostics: string[];

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  executionSnapshot: Record<string, unknown>;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  mappingItems: Array<{ id: number; testCaseId: number; tcRefId: string | null; title: string }>;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt: Date;
}
