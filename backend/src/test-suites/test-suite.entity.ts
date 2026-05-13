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
import { Project } from '../projects/project.entity';
import { Folder } from '../folders/folder.entity';
import { TestSuiteWorkflow } from './test-suite-workflow.entity';
import { TestSuiteBambooPlan } from './test-suite-bamboo-plan.entity';

@Entity('test_suites')
export class TestSuite {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ nullable: true, type: 'text' })
  description: string;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, (p) => p.testSuites, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @OneToMany(() => Folder, (f) => f.testSuite)
  folders: Folder[];

  @OneToMany(() => TestSuiteWorkflow, (workflow) => workflow.suite)
  workflows: TestSuiteWorkflow[];

  @OneToMany(() => TestSuiteBambooPlan, (plan) => plan.suite)
  bambooPlans: TestSuiteBambooPlan[];

  @Column({ default: 0 })
  position: number;

  @Column({ default: false })
  isDefault: boolean;

  @Column({ nullable: true })
  githubInstallationId: string | null;

  @Column({ nullable: true })
  githubRepoUrl: string | null;

  @Column({ nullable: true })
  githubRepoOwner: string | null;

  @Column({ nullable: true })
  githubRepoName: string | null;

  @Column({ nullable: true, default: 'main' })
  defaultBranch: string | null;

  @Column({ nullable: true })
  workflowFile: string | null;

  @Column({ nullable: true })
  bambooPlanUrl: string | null;

  @Column({ nullable: true })
  bambooBuildUrl: string | null;

  @Column({ nullable: true })
  bitbucketUrl: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
