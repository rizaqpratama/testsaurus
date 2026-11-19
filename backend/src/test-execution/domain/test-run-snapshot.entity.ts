import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { TestCase } from '../../test-management/domain/test-case.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRun } from './test-run.entity';

@Entity('test_run_snapshots')
export class TestRunSnapshot {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  testRunId: number;

  @ManyToOne(() => TestRun, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @Column()
  testRunExecutionId: number;

  @ManyToOne(() => TestRunExecution, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunExecutionId' })
  execution: TestRunExecution;

  @Column({ nullable: true })
  testCaseId: number | null;

  @ManyToOne(() => TestCase, { onDelete: 'SET NULL', eager: false, nullable: true })
  @JoinColumn({ name: 'testCaseId' })
  testCase: TestCase | null;

  @Column({ nullable: true })
  snapshotRefId: string | null;

  @Column()
  snapshotTitle: string;

  @Column({ type: 'jsonb', nullable: true })
  snapshotSteps: unknown;

  @Column({ type: 'text', nullable: true })
  snapshotBackground: string | null;

  @Column({ type: 'jsonb', nullable: true })
  snapshotTags: unknown;

  @Column({ nullable: true })
  snapshotFolderId: number | null;

  @CreateDateColumn()
  createdAt: Date;
}
