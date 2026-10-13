import { ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { validRepairRepository } from '@testsaurus/shared';

@Injectable()
export class AutomationRepairWorkerPolicy {
  constructor(private readonly config: ConfigService) {}

  assignment(): { projectIds: number[]; repositories: string[] | null } {
    const projectValues = (this.config.get<string>('AUTOMATION_REPAIR_WORKER_PROJECT_IDS') ?? '').split(',').map((value) => value.trim()).filter(Boolean);
    if (!projectValues.length || projectValues.some((value) => !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))) {
      throw new ServiceUnavailableException('Configure AUTOMATION_REPAIR_WORKER_PROJECT_IDS with the projects assigned to this worker');
    }
    const repoConfig = this.config.get<string>('AUTOMATION_REPAIR_WORKER_REPOSITORIES')?.trim();
    if (!repoConfig) throw new ServiceUnavailableException('Configure AUTOMATION_REPAIR_WORKER_REPOSITORIES (owner/repo list or * for assigned projects’ workflow repositories)');
    const repositories = repoConfig === '*' ? null : repoConfig.split(',').map((repo) => repo.trim());
    if (repositories?.some((repo) => !validRepairRepository(repo))) throw new ServiceUnavailableException('Invalid server-side repair worker repository assignment');
    return { projectIds: [...new Set(projectValues.map(Number))], repositories };
  }

  servesProject(projectId: number, repositories: string[]): boolean {
    try {
      const assignment = this.assignment();
      return assignment.projectIds.includes(projectId) && (!assignment.repositories || repositories.some((repo) =>
        assignment.repositories!.some((allowed) => allowed.toLowerCase() === repo.toLowerCase())));
    }
    catch (error) {
      if (error instanceof ServiceUnavailableException) return false;
      throw error;
    }
  }

  assertJob(job: { projectId: number; repositoryOwner: string; repositoryName: string }): void {
    const assignment = this.assignment();
    if (!assignment.projectIds.includes(job.projectId)
      || (assignment.repositories && !assignment.repositories.some((repo) => repo.toLowerCase() === `${job.repositoryOwner}/${job.repositoryName}`.toLowerCase()))) {
      throw new ForbiddenException('This job is outside the server-assigned worker projects or repositories');
    }
  }
}
