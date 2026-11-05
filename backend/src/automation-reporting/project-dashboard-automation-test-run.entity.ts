import { CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Project } from '../test-management/domain/project.entity';
import { TestRun } from '../test-runs/test-run.entity';

@Entity('project_dashboard_automation_test_runs')
export class ProjectDashboardAutomationTestRun {
  @PrimaryColumn()
  projectId: number;

  @PrimaryColumn()
  testRunId: number;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'projectId' })
  project: Project;

  @ManyToOne(() => TestRun, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'testRunId' })
  testRun: TestRun;

  @CreateDateColumn()
  createdAt: Date;
}
