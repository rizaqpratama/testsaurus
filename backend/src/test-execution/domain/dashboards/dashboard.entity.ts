import type { DashboardWidget } from '@testsaurus/shared';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../../identity/domain/user.entity';
import { Project } from '../../../test-management/domain/project.entity';

@Entity('dashboards')
@Index('dashboard_default_unique', ['projectId'], {
  unique: true,
  where: `"kind" = 'project_default'`,
})
@Index(
  'dashboard_personal_name_unique',
  ['projectId', 'ownerUserId', 'normalizedName'],
  { unique: true, where: `"kind" = 'personal'` },
)
@Check(
  `("kind" = 'project_default' AND "ownerUserId" IS NULL) OR ("kind" = 'personal' AND "ownerUserId" IS NOT NULL)`,
)
export class Dashboard {
  @PrimaryGeneratedColumn() id: number;
  @Column() projectId: number;
  @Column({ type: 'integer', nullable: true }) ownerUserId: number | null;
  @Column({ type: 'varchar' }) kind: 'project_default' | 'personal';
  @Column({ length: 80 }) name: string;
  @Column({ length: 80 }) normalizedName: string;
  @Column({ default: 1 }) schemaVersion: number;
  @Column({ default: 1 }) revision: number;
  @Column({ type: 'jsonb', default: '[]' }) widgets: DashboardWidget[];
  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ownerUserId' })
  owner: User;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

@Entity('dashboard_preferences')
export class DashboardPreference {
  @PrimaryColumn() projectId: number;
  @PrimaryColumn() userId: number;
  @Column({ type: 'integer', nullable: true }) dashboardId: number | null;
  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;
  @ManyToOne(() => Dashboard, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'dashboardId' })
  dashboard: Dashboard;
}
