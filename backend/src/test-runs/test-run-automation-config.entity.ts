import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  Index,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TestRun } from './test-run.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { ProjectJobPlan } from '../project-job-plans/project-job-plan.entity';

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

  @Column({ nullable: true, type: 'int' })
  @Index()
  jobPlanId: number | null;

  @ManyToOne(() => ProjectJobPlan, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'jobPlanId' })
  jobPlan: ProjectJobPlan | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
