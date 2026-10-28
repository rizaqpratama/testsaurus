import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import type { TestRunIngestDiagnostics } from '@testsaurus/shared';
import { TestRun } from './test-run.entity';

@Entity('test_run_ingests')
export class TestRunIngest {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  @Index('UQ_test_run_ingests_idempotency_key', { unique: true })
  idempotencyKey: string;

  @Column()
  testRunId: number;

  @Column({ nullable: true, type: 'int' })
  testRunExecutionId: number | null;

  @Column({ type: 'uuid', nullable: true })
  reportAttemptId: string | null;

  @Column({ default: false })
  artifactsComplete: boolean;

  @Column({ type: 'int', nullable: true })
  githubRunAttempt: number | null;

  @Column({ type: 'text', nullable: true })
  sourceDigest: string | null;

  @Column({ type: 'text', nullable: true })
  githubRunId: string | null;

  @Column({ type: 'text', nullable: true })
  rawArtifactKey: string | null;

  @Column({ type: 'jsonb', nullable: true })
  unmatchedTitles: string[] | null;

  /** Outline-row results attributed under tag-drift between Testsaurus and automation, kept visible instead of folded into skips. */
  @Column({ type: 'jsonb', nullable: true })
  driftedRefs: string[] | null;

  @Column({ type: 'jsonb', nullable: true })
  diagnostics: TestRunIngestDiagnostics | null;

  @ManyToOne(() => TestRun, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @CreateDateColumn()
  createdAt: Date;
}
