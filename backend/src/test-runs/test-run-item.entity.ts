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
import { TestCase } from '../test-cases/test-case.entity';
import { TestRunArtifact } from './test-run-artifact.entity';

export type ExecutionStatus =
  | 'not_executed'
  | 'passed'
  | 'failed'
  | 'skipped'
  | 'error'
  | 'other';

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
  testCaseId: number;

  @ManyToOne(() => TestCase, { onDelete: 'CASCADE', eager: false })
  @JoinColumn({ name: 'testCaseId' })
  testCase: TestCase;

  @Column({ default: 'not_executed' })
  executionStatus: ExecutionStatus;

  @Column({ nullable: true })
  assignedTo: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ type: 'text', nullable: true })
  stepStatuses: string | null;

  @Column({ nullable: true })
  jiraTicketId: string | null;

  @Column({ nullable: true })
  jiraCommentId: string | null;

  @Column({ type: 'timestamp', nullable: true })
  jiraPostedAt: Date | null;

  @OneToMany(() => TestRunArtifact, (a) => a.testRunItem, { cascade: true })
  artifacts: TestRunArtifact[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
