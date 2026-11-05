import { Injectable } from '@nestjs/common';
import { ProjectStats } from '@testsaurus/shared';

export type ProjectExecutionOverview = Pick<ProjectStats, 'testRuns' | 'teamWorkload'>;
export type ProjectExecutionOverviewReader = (projectId: number) => Promise<ProjectExecutionOverview>;

@Injectable()
export class ProjectExecutionOverviewRegistry {
  private reader?: ProjectExecutionOverviewReader;

  register(reader: ProjectExecutionOverviewReader): void {
    if (this.reader) throw new Error('Project execution overview reader is already registered');
    this.reader = reader;
  }

  read(projectId: number): Promise<ProjectExecutionOverview> {
    if (!this.reader) throw new Error('Project execution overview reader is not registered');
    return this.reader(projectId);
  }
}
