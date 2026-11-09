import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../users/user.entity';

export type AuditEntityType = 'TestCase' | 'Folder' | 'TestRun' | 'TestRunItem' | 'ProjectAutomationReporting' | 'ProjectDashboard';
export type AuditAction = 'created' | 'updated' | 'deleted' | 'trashed' | 'restored' | 'purged';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  entityType: string;

  @Column()
  entityId: number;

  @Column()
  projectId: number;

  @Column()
  action: string;

  @Column({ nullable: true })
  actorId: number | null;

  @Column({ nullable: true, length: 512 })
  actorSub: string | null;

  @Column({ type: 'jsonb', default: '{}' })
  diff: Record<string, any>;

  @CreateDateColumn()
  createdAt: Date;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL', eager: false })
  @JoinColumn({ name: 'actorId' })
  actor: User | null;
}
