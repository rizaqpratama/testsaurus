import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TestSuite } from './test-suite.entity';

@Entity('test_suite_workflows')
export class TestSuiteWorkflow {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  suiteId: number;

  @ManyToOne(() => TestSuite, (suite) => suite.workflows, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'suiteId' })
  suite: TestSuite;

  @Column()
  name: string;

  @Column()
  workflowFile: string;

  @Column({ nullable: true })
  githubRepoName: string | null;

  @Column({ nullable: true, default: 'master' })
  defaultBranch: string | null;

  @Column({ default: false })
  isDefault: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
