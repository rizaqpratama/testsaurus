import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm';
import { TestRun } from './test-run.entity';

@Entity('test_run_ingests')
export class TestRunIngest {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  @Index('UQ_test_run_ingests_idempotency_key', { unique: true })
  idempotencyKey: string;

  @Column()
  testRunId: number;

  @Column({ nullable: true, type: 'int' })
  testRunExecutionId: number | null;

  @Column({ type: 'uuid', nullable: true })
  executionAttemptId: string | null;

  @Column({ nullable: true })
  sourceDigest: string | null;

  @Column({ default: false })
  artifactsComplete: boolean;

  @Column({ type: 'jsonb', nullable: true })
  unmatchedTitles: string[] | null;

  @ManyToOne(() => TestRun, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @CreateDateColumn()
  createdAt: Date;
}
