import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { TestRunIngestDiagnostics } from '@testsaurus/shared';

/** Immutable outcomes live here; build items remain the current-outcome projection. */
@Entity('test_run_attempts')
@Index(['testRunExecutionId', 'attemptNumber'], { unique: true })
export class TestRunAttempt {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() testRunId: number;
  @Column() testRunExecutionId: number;
  @Column() attemptNumber: number;
  @Column() kind: 'initial' | 'rerun';
  @Column() status: 'reserved' | 'pending' | 'completed' | 'incomplete' | 'rejected';
  @Column('jsonb') selectedRefs: string[];
  @Column('jsonb', { default: [] }) results: Array<Record<string, unknown>>;
  @Column('text', { nullable: true }) jobPlanYaml: string | null;
  @Column('text', { nullable: true }) sourceRevision: string | null;
  @Column('text', { nullable: true }) githubRunId: string | null;
  @Column('text', { nullable: true }) githubWorkflowUrl: string | null;
  @Column('text', { nullable: true }) sourceDigest: string | null;
  @Column('text', { nullable: true }) rawArtifact: string | null;
  @Column('jsonb', { nullable: true }) diagnostics: TestRunIngestDiagnostics | null;
  @Column('jsonb', { nullable: true }) cumulativeReports: { allure: string; junit: string } | null;
  @Column('text', { nullable: true }) reportError: string | null;
  @CreateDateColumn() createdAt: Date;
  @Column('timestamp', { nullable: true }) finishedAt: Date | null;
}
