import type { SnapshotStep, StepStatus } from '@testsaurus/shared';
import { ExecutionStatus } from '@testsaurus/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { TestCase } from '../../test-management/domain/test-case.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRun } from './test-run.entity';

@Entity('test_run_items')
@Unique('UQ_test_run_items_identity', ['id', 'testRunId', 'testRunExecutionId'])
@Index('UQ_test_run_items_outline_child', ['testRunExecutionId', 'parentOutlineId', 'outlineIdx'], {
  unique: true,
  where: '"parentOutlineId" IS NOT NULL',
})
@Index('UQ_test_run_items_execution_tc_ref', ['testRunExecutionId', 'tcRefId'], {
  unique: true,
  where: '"tcRefId" IS NOT NULL',
})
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

  @Column({ nullable: true })
  parentOutlineId: number | null;

  @ManyToOne(() => TestRunItem, (item) => item.outlineChildren, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn([
    { name: 'parentOutlineId', referencedColumnName: 'id' },
    { name: 'testRunId', referencedColumnName: 'testRunId' },
    { name: 'testRunExecutionId', referencedColumnName: 'testRunExecutionId' },
  ])
  parentOutline: TestRunItem | null;

  @OneToMany(() => TestRunItem, (item) => item.parentOutline)
  outlineChildren: TestRunItem[];

  @Column({ type: 'integer', nullable: true })
  outlineIdx: number | null;

  @Column({ nullable: true })
  tcRefId: string | null;

  /** Null once the source case was permanently purged; the item keeps its snapshot. */
  @Column({ type: 'int', nullable: true })
  testCaseId: number | null;

  @ManyToOne(() => TestCase, { onDelete: 'SET NULL', eager: false, nullable: true })
  @JoinColumn({ name: 'testCaseId' })
  testCase: TestCase | null;

  @Column({ type: 'timestamptz', nullable: true })
  sourceDeletedAt: Date | null;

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

  @Column({ type: 'text', nullable: true })
  snapshotBackground: string | null;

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

  @Column({ type: 'jsonb', nullable: true })
  stepStatuses: StepStatus[] | null;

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
