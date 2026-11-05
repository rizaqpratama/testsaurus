import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { CucumberScenario, CucumberTag } from '@testsaurus/shared';
import { CucumberScenarioText } from './cucumber-scenario-text';
import { CUCUMBER_SOURCE, CucumberSource } from './cucumber-source';
import { ActionWordResource, CucumberFolderNode, JsonApiResource, ParsedActionWord } from './cucumber-source.types';

@Injectable()
export class CucumberSourceCatalog {
  constructor(
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Inject(CUCUMBER_SOURCE) private readonly remote: CucumberSource,
    private readonly scenarioText: CucumberScenarioText
  ) {}

  async getAllFolders(cucumberProjectId: string, userId?: number): Promise<JsonApiResource[]> {
    const body = await this.remote.fetch(`/api/projects/${cucumberProjectId}/folders`, userId);
    return Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
  }

  getFolderParentId(folder: JsonApiResource): string | null {
    const parentRel = folder.relationships?.parent?.data;
    if (parentRel && !Array.isArray(parentRel)) {
      return parentRel.id;
    }

    const rawParentId = folder.attributes?.['parent-id']
      ?? folder.attributes?.parent_id
      ?? folder.attributes?.parentId
      ?? null;

    if (typeof rawParentId === 'string') {
      const trimmed = rawParentId.trim();
      return trimmed || null;
    }

    if (typeof rawParentId === 'number') {
      return String(rawParentId);
    }

    return null;
  }

  buildFolderForest(folders: JsonApiResource[]): CucumberFolderNode[] {
    const nodes = new Map<string, CucumberFolderNode>();

    for (const folder of folders) {
      nodes.set(folder.id, { folder, children: [] });
    }

    const roots: CucumberFolderNode[] = [];
    for (const folder of folders) {
      const node = nodes.get(folder.id)!;
      const parentId = this.getFolderParentId(folder);
      const parentNode = parentId ? nodes.get(parentId) : undefined;

      if (parentNode) {
        parentNode.children.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }

  findFolderNodeById(nodes: CucumberFolderNode[], folderId: string): CucumberFolderNode | null {
    for (const node of nodes) {
      if (node.folder.id === folderId) {
        return node;
      }

      const childMatch = this.findFolderNodeById(node.children, folderId);
      if (childMatch) {
        return childMatch;
      }
    }

    return null;
  }

  async getActionWordsRaw(cucumberProjectId: string, userId?: number): Promise<ActionWordResource[]> {
    const cacheKey = `cucumber:actionwords:raw:${cucumberProjectId}`;
    const hit = await this.cache.get<ActionWordResource[]>(cacheKey);
    if (hit) return hit;

    const body = await this.remote.fetch(`/api/projects/${cucumberProjectId}/actionwords`, userId);
    const items = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    await this.cache.set(cacheKey, items, 600_000);
    return items as ActionWordResource[];
  }

  async getParsedActionWordMap(cucumberProjectId: string, userId?: number): Promise<Map<string, ParsedActionWord>> {
    const cacheKey = `cucumber:actionwords:parsed:${cucumberProjectId}`;
    const hit = await this.cache.get<[string, ParsedActionWord][]>(cacheKey);
    if (hit) return new Map(hit);

    const items = await this.getActionWordsRaw(cucumberProjectId, userId);
    const map = new Map<string, ParsedActionWord>();

    for (const item of items) {
      const definition = item.attributes?.definition;
      const name = item.attributes?.name;
      if (!definition || !name) continue;

      const parsed = this.scenarioText.parseActionWordDefinition(item.id, name, definition);
      map.set(parsed.name, parsed);
    }

    await this.cache.set(cacheKey, Array.from(map.entries()), 600_000);
    return map;
  }

  async getFolderName(
    cucumberProjectId: string,
    folderId: string,
    userId?: number,
  ): Promise<string | null> {
    const folders = await this.getAllFolders(cucumberProjectId, userId);
    const folder = folders.find((item) => item.id === folderId);
    return folder?.attributes?.name ?? null;
  }

  async getFolderParentMap(cucumberProjectId: string, userId?: number): Promise<Map<string, string | null>> {
    const cacheKey = `cucumber:folders:parents:${cucumberProjectId}`;
    const hit = await this.cache.get<[string, string | null][]>(cacheKey);
    if (hit) return new Map(hit);

    const folders = await this.getAllFolders(cucumberProjectId, userId);
    const parentMap = new Map<string, string | null>();
    for (const folder of folders) {
      parentMap.set(folder.id, this.getFolderParentId(folder));
    }

    await this.cache.set(cacheKey, Array.from(parentMap.entries()), 600_000);
    return parentMap;
  }

  async hydrateScenarioTags(
    cucumberProjectId: string,
    scenarioIds: string[],
    userId?: number,
  ): Promise<Map<string, CucumberTag[]>> {
    const wanted = new Set(scenarioIds);
    const result = new Map<string, CucumberTag[]>();
    if (wanted.size === 0) return result;

    let page = 1;
    const pageSize = 1000;

    while (wanted.size > 0) {
      const qs = new URLSearchParams({
        include: 'tags',
        'page[number]': String(page),
        'page[size]': String(pageSize),
      });

      const body = await this.remote.fetch(
        `/api/projects/${cucumberProjectId}/scenarios?${qs.toString()}`,
        userId,
      );

      const items = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
      if (items.length === 0) break;

      const tagMap = new Map<string, CucumberTag>();
      for (const inc of body.included ?? []) {
        if (inc.type !== 'tags') continue;
        tagMap.set(String(inc.id), {
          id: String(inc.id),
          key: String(inc.attributes?.key ?? ''),
          value: String(inc.attributes?.value ?? ''),
        });
      }

      for (const item of items) {
        const scenarioId = String(item.id);
        if (!wanted.has(scenarioId)) continue;

        const tagRels = item.relationships?.tags?.data;
        const tagRelsArray = Array.isArray(tagRels) ? tagRels : tagRels ? [tagRels] : [];
        const tags: CucumberTag[] = tagRelsArray
          .map((ref) => tagMap.get(String((ref as any).id)))
          .filter((tag): tag is CucumberTag => tag !== undefined);

        result.set(scenarioId, tags);
        wanted.delete(scenarioId);
      }

      if (items.length < pageSize) break;
      page += 1;
    }

    return result;
  }

  async mapScenarios(
    items: JsonApiResource[],
    included: JsonApiResource[],
    cucumberProjectId: string,
    userId?: number,
  ): Promise<CucumberScenario[]> {
    const tagMap = new Map<string, CucumberTag>();
    const folderMap = new Map<string, string>();
    const actionWords = await this.getParsedActionWordMap(cucumberProjectId, userId);

    for (const inc of included) {
      if (inc.type === 'tags') {
        tagMap.set(inc.id, {
          id: inc.id,
          key: inc.attributes?.key ?? '',
          value: inc.attributes?.value ?? '',
        });
      } else if (inc.type === 'folders') {
        folderMap.set(inc.id, inc.attributes?.name ?? '');
      }
    }

    return Promise.all(items.map(async (item) => {
      const attrs = item.attributes ?? {};
      const scenarioFolderId = String(attrs['folder-id'] ?? '');

      const tagRels = item.relationships?.tags?.data;
      const tagRelsArray = Array.isArray(tagRels) ? tagRels : tagRels ? [tagRels] : [];
      const tags: CucumberTag[] = tagRelsArray
        .map((ref) => tagMap.get((ref as any).id))
        .filter((tag): tag is CucumberTag => tag !== undefined);

      return {
        id: item.id,
        name: attrs.name ?? '',
        description: attrs.description ?? '',
        folderId: scenarioFolderId,
        folderName: folderMap.get(scenarioFolderId) ?? null,
        content: await this.buildScenarioContent(attrs, attrs.name ?? '', actionWords),
        priority: tags.find((tag) => tag.key === 'priority')?.value ?? null,
        tags,
      };
    }));
  }

  async buildScenarioContent(
    attrs: Record<string, any>,
    scenarioName: string,
    actionWords: Map<string, ParsedActionWord>,
  ): Promise<string> {
    const definition = typeof attrs.definition === 'string' ? attrs.definition : '';
    if (definition.trim()) {
      const parsed = this.scenarioText.parseDefinition(definition);
      if (parsed.length > 0) {
        return this.scenarioText.reconstructDefinitionGherkin(parsed, scenarioName, actionWords);
      }
    }

    return this.scenarioText.reconstructGherkin(attrs.steps ?? [], scenarioName);
  }
}
