import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { TestCoverageCounts } from '@testsaurus/shared';
import { Project } from '../projects/project.entity';

@Entity('project_test_coverage_snapshots')
@Index('coverage_snapshot_project_day_version', ['projectId', 'captureDate', 'definitionVersion'], { unique: true })
@Index(['projectId', 'calculatedAt'])
export class ProjectTestCoverageSnapshot {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  projectId: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @Column({ type: 'date' })
  captureDate: string;

  @Column({ type: 'timestamptz' })
  calculatedAt: Date;

  @Column({ type: 'int', default: 1 })
  definitionVersion: number;

  @Column({ type: 'varchar', default: 'test_cases' })
  source: 'test_cases';

  @Column({ type: 'int' })
  eligibleCount: number;

  @Column({ type: 'int' })
  autoCount: number;

  @Column({ type: 'jsonb' })
  categoryCounts: TestCoverageCounts;

  @Column({ type: 'numeric', precision: 7, scale: 4, nullable: true })
  coveragePercent: string | null;

  @Column({ type: 'varchar' })
  availability: 'ready' | 'no_eligible_cases';

  @Column({ type: 'boolean', default: true })
  complete: boolean;
}
