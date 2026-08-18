import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import { TestRun } from './test-run.entity';
import { TestRunExecution } from './test-run-execution.entity';

@Entity('test_run_bamboo_builds')
export class TestRunBambooBuild {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  testRunId: number;

  @ManyToOne(() => TestRun, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @Column()
  testRunExecutionId: number;

  @OneToOne(() => TestRunExecution, (execution) => execution.bambooBuild, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunExecutionId' })
  execution: TestRunExecution;

  @Column()
  planKey: string;

  @Column({ nullable: true })
  buildNumber: string | null;

  @Column({ nullable: true })
  buildResultKey: string | null;

  @Column({ nullable: true })
  buildUrl: string | null;

  @Column({ type: 'timestamp', nullable: true })
  queuedAt: Date | null;

  @Column({ nullable: true })
  triggeredByUserId: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
