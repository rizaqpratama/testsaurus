import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { CucumberFolder } from '@testsaurus/shared';
import { CucumberMigrationState } from '../../domain/cucumber-migration-state';
import { CUCUMBER_SOURCE, CucumberSource } from '../../domain/cucumber-source';
import { CucumberSourceCatalog } from '../../domain/cucumber-source-catalog';

@Injectable()
export class ListCucumberFoldersUseCase {
  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Inject(CUCUMBER_SOURCE) private readonly remote: CucumberSource,
    private readonly sourceCatalog: CucumberSourceCatalog,
    private readonly state: CucumberMigrationState
  ) {}

  async execute(input: { cucumberProjectId: string; parentFolderId?: string; testsaurusProjectId?: number; userId?: number }): Promise<CucumberFolder[]> {
    const { cucumberProjectId, parentFolderId, testsaurusProjectId, userId } = input;
    const path = parentFolderId
      ? `/api/projects/${cucumberProjectId}/folders/${parentFolderId}/children`
      : `/api/projects/${cucumberProjectId}/folders`;

    const gen = await this.state.getStateGeneration(testsaurusProjectId, cucumberProjectId);
    const cacheKey = testsaurusProjectId
      ? `cucumber:folders:view:${testsaurusProjectId}:${cucumberProjectId}:${parentFolderId ?? 'root'}:v${gen}`
      : null;
    const hit = cacheKey ? await this.cache.get<CucumberFolder[]>(cacheKey) : null;
    if (hit) return hit;

    const body = await this.remote.fetch(path, userId);
    const items = Array.isArray(body.data) ? body.data : [body.data];

    const folders = items.map((item) => {
      return {
        id: item.id,
        name: item.attributes?.name ?? '',
        parentId: this.sourceCatalog.getFolderParentId(item),
      };
    });

    const annotated = await this.state.annotateFolders(folders, testsaurusProjectId, cucumberProjectId);
    if (cacheKey) await this.cache.set(cacheKey, annotated, 300_000);
    return annotated;
  }
}
