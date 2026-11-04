import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { CucumberScenariosPage } from '@testsaurus/shared';
import { CucumberMigrationState } from './cucumber-migration-state';
import { CUCUMBER_SOURCE, CucumberSource } from './cucumber-source';
import { CucumberSourceCatalog } from './cucumber-source-catalog';

@Injectable()
export class CucumberScenariosQuery {
  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Inject(CUCUMBER_SOURCE) private readonly remote: CucumberSource,
    private readonly sourceCatalog: CucumberSourceCatalog,
    private readonly state: CucumberMigrationState
  ) {}

  async listScenarios(
    cucumberProjectId: string,
    options: {
      folderId?: string;
      page?: number;
      perPage?: number;
      search?: string;
      testsaurusProjectId?: number;
      userId?: number;
    } = {},
  ): Promise<CucumberScenariosPage> {
    const { folderId, page = 1, perPage = 50, search, testsaurusProjectId, userId } = options;

    if (search?.trim()) {
      return this.searchScenarios(cucumberProjectId, search.trim(), {
        folderId,
        page,
        perPage,
        testsaurusProjectId,
        userId,
      });
    }

    if (folderId) {
      return this.filterScenariosByFolder(cucumberProjectId, {
        folderId,
        page,
        perPage,
        testsaurusProjectId,
        userId,
      });
    }

    const qs = new URLSearchParams({
      include: 'tags,folder',
      'page[number]': String(page),
      'page[size]': String(perPage),
    });
    if (folderId) qs.set('filter[folder-id]', folderId);

    const gen = await this.state.getStateGeneration(testsaurusProjectId, cucumberProjectId);
    const cacheKey = testsaurusProjectId
      ? `cucumber:scenarios:view:${testsaurusProjectId}:${cucumberProjectId}:${folderId ?? 'root'}:${page}:${perPage}:v${gen}`
      : null;
    const hit = cacheKey ? await this.cache.get<CucumberScenariosPage>(cacheKey) : null;
    if (hit) return hit;

    const body = await this.remote.fetch(
      `/api/projects/${cucumberProjectId}/scenarios?${qs.toString()}`,
      userId,
    );

    const items = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    const included = body.included ?? [];
    const total: number = body.meta?.['total-count'] ?? body.meta?.['record-count'] ?? items.length;
    const scenarios = await this.sourceCatalog.mapScenarios(items, included, cucumberProjectId, userId);

    const annotatedScenarios =
      testsaurusProjectId
        ? await this.state.annotateScenarios(testsaurusProjectId, cucumberProjectId, scenarios)
        : scenarios;

    const result = {
      data: annotatedScenarios,
      meta: { total, page, perPage, pages: Math.ceil(total / perPage) || 1 },
    };

    if (cacheKey) await this.cache.set(cacheKey, result, 300_000);
    return result;
  }

  async filterScenariosByFolder(
    cucumberProjectId: string,
    options: {
      folderId: string;
      page: number;
      perPage: number;
      testsaurusProjectId?: number;
      userId?: number;
    },
  ): Promise<CucumberScenariosPage> {
    const { folderId, page, perPage, testsaurusProjectId, userId } = options;
    const gen = await this.state.getStateGeneration(testsaurusProjectId, cucumberProjectId);
    const cacheKey = testsaurusProjectId
      ? `cucumber:scenarios:folder:${testsaurusProjectId}:${cucumberProjectId}:${folderId}:${page}:${perPage}:v${gen}`
      : null;
    const hit = cacheKey ? await this.cache.get<CucumberScenariosPage>(cacheKey) : null;
    if (hit) return hit;

    const qs = new URLSearchParams({ include: 'tags' });
    const [body, folderName] = await Promise.all([
      this.remote.fetch(
        `/api/projects/${cucumberProjectId}/folders/${folderId}/scenarios?${qs.toString()}`,
        userId,
      ),
      this.sourceCatalog.getFolderName(cucumberProjectId, folderId, userId),
    ]);

    const items = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    const included = body.included ?? [];
    const allScenarios = (await this.sourceCatalog.mapScenarios(items, included, cucumberProjectId, userId)).map((scenario) => ({
      ...scenario,
      folderId: scenario.folderId || folderId,
      folderName: scenario.folderName ?? folderName,
    }));

    const start = (page - 1) * perPage;
    const paged = allScenarios.slice(start, start + perPage);
    const annotated =
      testsaurusProjectId
        ? await this.state.annotateScenarios(testsaurusProjectId, cucumberProjectId, paged)
        : paged;

    const result = {
      data: annotated,
      meta: {
        total: allScenarios.length,
        page,
        perPage,
        pages: Math.ceil(allScenarios.length / perPage) || 1,
      },
    };

    if (cacheKey) await this.cache.set(cacheKey, result, 300_000);
    return result;
  }

  async searchScenarios(
    cucumberProjectId: string,
    search: string,
    options: {
      folderId?: string;
      page: number;
      perPage: number;
      testsaurusProjectId?: number;
      userId?: number;
    },
  ): Promise<CucumberScenariosPage> {
    const { folderId, page, perPage, testsaurusProjectId, userId } = options;
    const gen = await this.state.getStateGeneration(testsaurusProjectId, cucumberProjectId);
    const cacheKey = testsaurusProjectId
      ? `cucumber:scenarios:search:${testsaurusProjectId}:${cucumberProjectId}:${folderId ?? 'root'}:${search}:${page}:${perPage}:v${gen}`
      : null;
    const hit = cacheKey ? await this.cache.get<CucumberScenariosPage>(cacheKey) : null;
    if (hit) return hit;

    const qs = new URLSearchParams({
      include: 'tags,folder',
      'page[size]': '1000',
      'page[number]': '1',
    });

    const [bodyResult, folderParentMap] = await Promise.all([
      this.remote.fetch(`/api/projects/${cucumberProjectId}/scenarios?${qs.toString()}`, userId),
      folderId ? this.sourceCatalog.getFolderParentMap(cucumberProjectId, userId) : Promise.resolve(new Map<string, string | null>()),
    ]);

    const items = Array.isArray(bodyResult.data) ? bodyResult.data : bodyResult.data ? [bodyResult.data] : [];
    const included = bodyResult.included ?? [];
    const allScenarios = await this.sourceCatalog.mapScenarios(items, included, cucumberProjectId, userId);

    let subtreeIds: Set<string> | null = null;
    if (folderId) {
      subtreeIds = new Set<string>([folderId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const [candidateId, parentId] of folderParentMap.entries()) {
          if (parentId && subtreeIds.has(parentId) && !subtreeIds.has(candidateId)) {
            subtreeIds.add(candidateId);
            changed = true;
          }
        }
      }
    }

    const q = search.toLowerCase();
    const filtered = allScenarios.filter((scenario) => {
      if (subtreeIds && !subtreeIds.has(scenario.folderId)) return false;
      if (scenario.name.toLowerCase().includes(q)) return true;
      if (scenario.folderName?.toLowerCase().includes(q)) return true;
      if (scenario.tags.some((tag) => tag.key.toLowerCase().includes(q) || tag.value.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });

    const start = (page - 1) * perPage;
    const paged = filtered.slice(start, start + perPage);
    const annotated =
      testsaurusProjectId
        ? await this.state.annotateScenarios(testsaurusProjectId, cucumberProjectId, paged)
        : paged;

    const result = {
      data: annotated,
      meta: {
        total: filtered.length,
        page,
        perPage,
        pages: Math.ceil(filtered.length / perPage) || 1,
      },
    };

    if (cacheKey) await this.cache.set(cacheKey, result, 300_000);
    return result;
  }
}
