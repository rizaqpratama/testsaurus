import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { JobPlanDocument } from '@testsaurus/shared';
import { Project } from '../projects/project.entity';

@Entity('project_job_plans')
@Index(['projectId', 'key'], { unique: true })
export class ProjectJobPlan {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column()
  key: string;

  @Column({ type: 'jsonb' })
  document: JobPlanDocument;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
