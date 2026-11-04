import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../../identity/domain/user.entity';
import { Project } from './project.entity';

export type CucumberMigrationSkipEntityType = 'folder' | 'scenario';

@Entity('cucumber_migration_skips')
@Unique(['projectId', 'cucumberProjectId', 'entityType', 'entityId'])
export class CucumberMigrationSkip {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column({ length: 255 })
  cucumberProjectId: string;

  @Column({ length: 32 })
  entityType: CucumberMigrationSkipEntityType;

  @Column({ length: 255 })
  entityId: string;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ nullable: true })
  actorId: number | null;

  @Column({ nullable: true, length: 512 })
  actorSub: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'actorId' })
  actor: User | null;
}
