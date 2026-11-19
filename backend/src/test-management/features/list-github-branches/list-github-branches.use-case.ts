import { Inject, Injectable } from '@nestjs/common';
import { GITHUB_CATALOG_SOURCE, GithubCatalogSource } from '../../domain/github-catalog-source';
import { GithubDiscoveryAccessResolver } from '../../domain/github-discovery-access';
@Injectable()
export class ListGithubBranchesUseCase {
  constructor(private readonly access: GithubDiscoveryAccessResolver, @Inject(GITHUB_CATALOG_SOURCE) private readonly source: GithubCatalogSource) { }
  async execute(input: { projectId: number; userId: number; repoName: string; }): ReturnType<GithubCatalogSource['listBranches']> {
    const access = await this.access.resolve(input.projectId, input.userId);
    return this.source.listBranches(access, input.repoName);
  }
}
