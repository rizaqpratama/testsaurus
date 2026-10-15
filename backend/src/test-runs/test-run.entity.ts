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
} from 'typeorm';
import { TestRunExecution } from './test-run-execution.entity';
import { Project } from '../projects/project.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunStatus } from '@testsaurus/shared';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { TestRunAutomationConfig } from './test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './test-run-configured-test-case.entity';

@Entity('test_runs')
export class TestRun {
  @Column({ type: 'jsonb', nullable: true })
  repairContext: import('@testsaurus/shared').RepairContext | null;

  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ default: 'not_started' })
  status: TestRunStatus;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column({ nullable: true })
  testSuiteId: number | null;

  @ManyToOne(() => TestSuite, { onDelete: 'SET NULL', eager: false, nullable: true })
  @JoinColumn({ name: 'testSuiteId' })
  testSuite: TestSuite | null;

  @Column({ nullable: true })
  testSuiteWorkflowId: number | null;

  @ManyToOne(() => TestSuiteWorkflow, { onDelete: 'SET NULL', eager: false, nullable: true })
  @JoinColumn({ name: 'testSuiteWorkflowId' })
  testSuiteWorkflow: TestSuiteWorkflow | null;

  @Column({ default: 'manual' })
  executionMode: 'manual' | 'automated';

  @Column({ default: false })
  repairAgentEnabled: boolean;

  @Column({ default: 'full' })
  scope: 'full' | 'subset';

  @Column({ type: 'jsonb', nullable: true })
  scopeFilter: Record<string, unknown> | null;

  @Column({ nullable: true })
  branch: string | null;

  @Column({ nullable: true })
  commit: string | null;

  @Column({ nullable: true })
  githubRunId: string | null;

  @Column({ nullable: true })
  githubWorkflowUrl: string | null;

  @Column({ nullable: true })
  githubCheckRunId: string | null;

  @Column({ nullable: true, type: 'int' })
  githubActorUserId: number | null;

  @Column({ type: 'timestamp', nullable: true })
  callbackReceivedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  startedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  finishedAt: Date | null;

  @Column({ nullable: true, type: 'int' })
  currentExecutionId: number | null;

  // Not a mapped relation (a mapped one would rewrite currentExecutionId when a
  // run loaded with an older selected execution is saved). The service fills it
  // with the execution the payload represents — the current one by default.
  currentExecution?: TestRunExecution | null;

  @OneToMany(() => TestRunExecution, (execution) => execution.testRun)
  executions: TestRunExecution[];

  @OneToOne(() => TestRunAutomationConfig, (config) => config.testRun)
  automationConfig?: TestRunAutomationConfig | null;

  @OneToMany(() => TestRunConfiguredTestCase, (configured) => configured.testRun)
  configuredTestCases?: TestRunConfiguredTestCase[];

  // No cascade: items are persisted explicitly via their repository. A cascade
  // here would re-save stale in-memory items whenever the run row is saved.
  @OneToMany(() => TestRunItem, (item) => item.testRun)
  items: TestRunItem[];

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
