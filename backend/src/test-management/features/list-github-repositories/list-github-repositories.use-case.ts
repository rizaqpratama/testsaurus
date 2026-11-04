import { Inject, Injectable } from '@nestjs/common';
import { GITHUB_CATALOG_SOURCE, GithubCatalogSource } from '../../domain/github-catalog-source';
import { GithubDiscoveryAccessResolver } from '../../domain/github-discovery-access';
@Injectable()
export class ListGithubRepositoriesUseCase {
  constructor(private readonly access: GithubDiscoveryAccessResolver, @Inject(GITHUB_CATALOG_SOURCE) private readonly source: GithubCatalogSource) { }
  async execute(input: { projectId: number; userId: number }): ReturnType<GithubCatalogSource['listRepos']> {
    const access = await this.access.resolve(input.projectId, input.userId);
    return this.source.listRepos(access);
  }
}
