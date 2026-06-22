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
import { Project } from '../projects/project.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunStatus } from '@testsaurus/shared';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { TestSuiteBambooPlan } from '../test-suites/test-suite-bamboo-plan.entity';
import { TestRunBambooBuild } from './test-run-bamboo-build.entity';

@Entity('test_runs')
export class TestRun {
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

  @Column({ nullable: true })
  testSuiteBambooPlanId: number | null;

  @ManyToOne(() => TestSuiteBambooPlan, { onDelete: 'SET NULL', eager: false, nullable: true })
  @JoinColumn({ name: 'testSuiteBambooPlanId' })
  testSuiteBambooPlan: TestSuiteBambooPlan | null;

  @Column({ default: 'manual' })
  executionMode: 'manual' | 'automated';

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

  @OneToMany(() => TestRunItem, (item) => item.testRun, { cascade: true })
  items: TestRunItem[];

  @OneToOne(() => TestRunBambooBuild, (build) => build.testRun, { cascade: true, nullable: true })
  bambooBuild: TestRunBambooBuild | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
