import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunIngest } from '../test-runs/test-run-ingest.entity';

@Entity('test_run_report_sources')
@Index(['testRunExecutionId', 'sourceDigest'], { unique: true })
export class TestRunReportSource {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  testRunExecutionId: number;

  @ManyToOne(() => TestRunExecution, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunExecutionId' })
  testRunExecution: TestRunExecution;

  @Column({ type: 'int', nullable: true })
  testRunIngestId: number | null;

  @ManyToOne(() => TestRunIngest, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'testRunIngestId' })
  testRunIngest: TestRunIngest | null;

  @Column({ type: 'text' })
  sourceDigest: string;

  @Column({ type: 'int', nullable: true })
  githubRunAttempt: number | null;

  @Column({ type: 'text' })
  storageKey: string;

  @CreateDateColumn()
  createdAt: Date;
}
