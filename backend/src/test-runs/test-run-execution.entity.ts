import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunStatus, TestRunExecutionTrigger, ExecutionPlanSummary } from '@testsaurus/shared';

@Entity('test_run_executions')
@Index(['testRunId'])
@Index(['testRunId', 'executionIndex'], { unique: true })
export class TestRunExecution {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  testRunId: number;

  @ManyToOne(() => TestRun, (run) => run.executions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @Column()
  executionIndex: number;

  /** Fences report workers and callbacks when this build is dispatched again. */
  @Column({ type: 'uuid', default: () => 'gen_random_uuid()' })
  reportAttemptId: string;

  @Column({ type: 'int', nullable: true })
  reportGithubAttempt: number | null;

  @Column({ default: 'not_started' })
  status: TestRunStatus;

  @Column({ default: 'manual' })
  trigger: TestRunExecutionTrigger;

  @Column({ nullable: true })
  branch: string | null;

  @Column({ nullable: true })
  commit: string | null;

  @Column({ nullable: true, type: 'int' })
  configurationVersion: number | null;

  @Column({ nullable: true, type: 'int' })
  @Index()
  testSuiteWorkflowId: number | null;

  @Column({ nullable: true })
  workflowName: string | null;

  @Column({ nullable: true })
  githubRepoOwner: string | null;

  @Column({ nullable: true })
  githubRepoName: string | null;

  @Column({ nullable: true })
  githubWorkflowFile: string | null;

  @Column({ nullable: true })
  githubRunId: string | null;

  @Column({ nullable: true })
  githubWorkflowUrl: string | null;

  @Column({ nullable: true })
  githubCheckRunId: string | null;

  @Column({ nullable: true, type: 'int' })
  githubActorUserId: number | null;

  @Column({ nullable: true })
  jobPlanKey: string | null;

  @Column({ nullable: true, type: 'text' })
  jobPlanYaml: string | null;

  @Column({ nullable: true, type: 'int' })
  createdByUserId: number | null;

  @Column({ type: 'timestamp', nullable: true })
  callbackReceivedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  finishedAt: Date | null;

  @OneToMany(() => TestRunItem, (item) => item.execution)
  items: TestRunItem[];

  // Computed by the service for list/detail responses; not a column.
  summary?: { total: number; executed: number; byExecutionStatus: Record<string, number> };
  executionPlan?: ExecutionPlanSummary | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
