import { Inject, Injectable } from '@nestjs/common';
import { GITHUB_CATALOG_SOURCE, GithubCatalogSource } from '../../domain/github-catalog-source';
import { GithubDiscoveryAccessResolver } from '../../domain/github-discovery-access';
@Injectable()
export class ListGithubTestDataProfilesUseCase {
  constructor(private readonly access: GithubDiscoveryAccessResolver, @Inject(GITHUB_CATALOG_SOURCE) private readonly source: GithubCatalogSource) { }
  async execute(input: { projectId: number; userId: number; repoName: string; ref?: string }): ReturnType<GithubCatalogSource['listTestDataProfiles']> {
    const access = await this.access.resolve(input.projectId, input.userId);
    return this.source.listTestDataProfiles(access, input.repoName, input.ref);
  }
}
