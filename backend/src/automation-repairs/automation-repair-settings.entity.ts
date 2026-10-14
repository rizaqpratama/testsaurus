import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import type { AutomationRepairSourceMode } from '@testsaurus/shared';

@Entity('automation_repair_settings')
export class AutomationRepairSettingsEntity {
  @PrimaryColumn({ type: 'int' }) projectId: number;
  @Column({ type: 'varchar', length: 255, default: '' }) baseBranch: string;
  @Column({ type: 'varchar', length: 32, default: 'latest_branch' }) sourceMode: AutomationRepairSourceMode;
  @Column({ default: false }) autoPublishDraft: boolean;
  @Column({ type: 'text', nullable: true, select: false }) publisherToken: string | null;
  @Column({ type: 'varchar', length: 16, default: 'manual' }) queueMode: 'manual' | 'daily';
  @Column({ type: 'varchar', length: 5, default: '02:00' }) dailyTime: string;
  @Column({ type: 'varchar', length: 100, default: 'UTC' }) timeZone: string;
  @Column({ type: 'int', nullable: true }) scheduledByUserId: number | null;
  @Column({ type: 'timestamp', nullable: true }) nextScheduledAt: Date | null;
  @Column({ type: 'timestamp', nullable: true }) lastScheduledAt: Date | null;
  @Column({ type: 'text', nullable: true }) scheduleError: string | null;
  @UpdateDateColumn({ type: 'timestamp' }) updatedAt: Date;
}

@Entity('automation_repair_workers')
export class AutomationRepairWorker {
  @PrimaryColumn({ type: 'varchar', length: 255 }) workerId: string;
  @Column({ type: 'varchar', length: 255 }) repository: string;
  @Column({ type: 'timestamp' }) lastSeenAt: Date;
  @Column({ type: 'jsonb', nullable: true }) allowedRepositories: string[] | null;
}
