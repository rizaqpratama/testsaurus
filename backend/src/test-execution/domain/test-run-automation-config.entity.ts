import type { ExecutionLayout } from '@testsaurus/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TestSuiteWorkflow } from '../../test-management/domain/test-suite-workflow.entity';
import { TestRun } from './test-run.entity';

export interface StoredOutlineSelection {
  testCaseId: number;
  rowIndexes: number[];
}

@Entity('test_run_automation_configs')
export class TestRunAutomationConfig {
  @PrimaryColumn()
  testRunId: number;

  @OneToOne(() => TestRun, (run) => run.automationConfig, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @Column({ nullable: true, type: 'int' })
  @Index()
  testSuiteWorkflowId: number | null;

  @ManyToOne(() => TestSuiteWorkflow, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'testSuiteWorkflowId' })
  workflow: TestSuiteWorkflow | null;

  @Column()
  branch: string;

  @Column({ nullable: true })
  commit: string | null;

  @Column({ default: 1 })
  version: number;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  outlineSelections: StoredOutlineSelection[];

  @Column({ type: 'jsonb', nullable: true })
  executionLayout: ExecutionLayout | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
