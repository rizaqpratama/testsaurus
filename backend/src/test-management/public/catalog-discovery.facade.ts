import { Injectable } from '@nestjs/common';
import { ListGithubBranchesUseCase } from '../features/list-github-branches/list-github-branches.use-case';

/** Branch choices for catalog workflow configuration, including Execution's editor. */
@Injectable()
export class CatalogDiscoveryFacade {
  constructor(private readonly branches: ListGithubBranchesUseCase) { }

  listBranches(projectId: number, repoName: string, userId: number): Promise<Array<{ name: string; commitSha: string; protected: boolean }>> {
    return this.branches.execute({ projectId, repoName, userId });
  }
}
