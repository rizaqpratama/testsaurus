import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { TestRun } from './test-run.entity';

@Entity('test_run_notification_configs')
export class TestRunNotificationConfig {
  @PrimaryColumn()
  testRunId: number;

  @OneToOne(() => TestRun, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @Column({ default: false })
  enabled: boolean;

  @Column({ type: 'timestamp', nullable: true })
  lastNotifiedAt: Date | null;

  @Column({ type: 'int', nullable: true })
  lastNotifiedExecutionId: number | null;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
