import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { TestRun } from './test-run.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { ExecutionStatus } from '@testsaurus/shared';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import type { OutlineRowExecutionStatus, SnapshotStep } from '@testsaurus/shared';

@Entity('test_run_items')
export class TestRunItem {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  testRunId: number;

  @ManyToOne(() => TestRun, (run) => run.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @Column()
  testRunExecutionId: number;

  @ManyToOne(() => TestRunExecution, (execution) => execution.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunExecutionId' })
  execution: TestRunExecution;

  @Column()
  testCaseId: number;

  @ManyToOne(() => TestCase, { onDelete: 'CASCADE', eager: false })
  @JoinColumn({ name: 'testCaseId' })
  testCase: TestCase;

  @Column({ nullable: true })
  testRunSnapshotId: number | null;

  @ManyToOne(() => TestRunSnapshot, { onDelete: 'SET NULL', eager: false, nullable: true })
  @JoinColumn({ name: 'testRunSnapshotId' })
  testRunSnapshot: TestRunSnapshot | null;

  @Column({ nullable: true })
  snapshotTitle: string | null;

  @Column({ type: 'jsonb', nullable: true })
  snapshotSteps: unknown;

  @Column({ type: 'jsonb', nullable: true })
  snapshotStepsList: SnapshotStep[] | null;

  @Column({ type: 'jsonb', nullable: true })
  snapshotTags: unknown;

  @Column({ nullable: true })
  snapshotFolderId: number | null;

  @Column({ default: 'not_executed' })
  executionStatus: ExecutionStatus;

  @Column({ nullable: true })
  assignedTo: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'text', nullable: true })
  stepStatuses: string | null;

  @Column({ type: 'jsonb', nullable: true })
  outlineExecutionStatuses: OutlineRowExecutionStatus[] | null;

  @Column({ nullable: true })
  jiraTicketId: string | null;

  @Column({ nullable: true })
  jiraCommentId: string | null;

  @Column({ type: 'timestamp', nullable: true })
  jiraPostedAt: Date | null;

  @Column({ nullable: true })
  duration: number | null;

  @Column({ type: 'text', nullable: true })
  errorLog: string | null;

  @Column({ type: 'text', nullable: true })
  errorStack: string | null;

  @Column({ default: 0 })
  retryCount: number;

  @Column({ type: 'jsonb', nullable: true })
  attachments: unknown;

  @OneToMany(() => TestRunArtifact, (a) => a.testRunItem, { cascade: true })
  artifacts: TestRunArtifact[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
