import { SystemIntegrationCredentialsFacade } from '../identity/public/system-integration-credentials.facade';
// TEMPORARY — remove when Cucumber Studio migration is complete.

import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type {
  CucumberFolder,
  CucumberImportResult,
  CucumberMigrationState,
  CucumberScenario,
  CucumberScenariosPage,
  CucumberTag,
  TestCaseAutomationCoverage,
} from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { Folder } from '../folders/folder.entity';
import { IdentityFacade } from '../identity/public/identity.facade';
import { TestCaseMetadata } from '../test-cases/test-case-metadata.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { CatalogCasesFacade } from '../test-management/public/catalog-cases.facade';
import { FolderCatalogFacade } from '../test-management/public/folder-catalog.facade';
import { TestSuite } from '../test-suites/test-suite.entity';
import { CucumberMigrationSkip } from './cucumber-migration-skip.entity';
import { CucumberImportBodyDto } from './dto/cucumber-import-body.dto';
import type { SyncFolderStructureDto } from './dto/sync-folder-structure.dto';

interface JsonApiResource {
  id: string;
  type: string;
  attributes: Record<string, any>;
  relationships?: Record<string, { data?: { id: string; type: string } | { id: string; type: string }[] }>;
}

interface JsonApiResponse {
  data: JsonApiResource | JsonApiResource[];
  included?: JsonApiResource[];
  meta?: Record<string, any>;
}

interface CucumberFolderNode {
  folder: JsonApiResource;
  children: CucumberFolderNode[];
}

interface RawStep {
  action?: string;
  result?: string;
  keyword?: string;
  value?: string;
}

type DefinitionStep =
  | { kind: 'action'; value: string }
  | { kind: 'result'; value: string }
  | {
      kind: 'call';
      value: string;
      keyword?: 'Given' | 'When' | 'Then' | 'And' | 'But';
      targetName: string;
      args: Record<string, string>;
    };

interface ParsedActionWord {
  id: string;
  name: string;
  params: Record<string, string>;
  steps: DefinitionStep[];
}

interface ImportedScenarioRow {
  scenarioId: string;
  testCaseId: number;
}

interface ActionWordResource {
  id: string;
  type: string;
  attributes?: {
    name?: string;
    definition?: string;
  };
}

type AuditActor = { id: number | null; sub: string | null };
type TestCasePriority = 'low' | 'medium' | 'high' | 'critical';
type CucumberCredentials = {
  accessToken: string;
  clientId: string;
  uid: string;
};

const VALID_PRIORITIES = new Set<string>(['low', 'medium', 'high', 'critical']);
const MAX_FOLDER_SKIP_DEPTH = 1000;
const MAX_ACTION_WORD_EXPANSION_DEPTH = 10;
const PATH_SEPARATOR = '>';

function normalizePriority(raw: string | null): TestCasePriority {
  if (raw && VALID_PRIORITIES.has(raw.toLowerCase())) {
    return raw.toLowerCase() as TestCasePriority;
  }
  return 'medium';
}

function toCompleteCredentials(
  creds: { accessToken?: string | null; clientId?: string | null; uid?: string | null },
): CucumberCredentials | null {
  if (creds.accessToken && creds.clientId && creds.uid) {
    return {
      accessToken: creds.accessToken,
      clientId: creds.clientId,
      uid: creds.uid,
    };
  }
  return null;
}

@Injectable()
export class CucumberImportService {
  private readonly logger = new Logger(CucumberImportService.name);
  private readonly baseUrl = 'https://studio.cucumberstudio.com';
  private readonly fallbackAccessToken: string | null;
  private readonly fallbackClientId: string | null;
  private readonly fallbackUid: string | null;

  constructor(
    private readonly config: ConfigService,
    private readonly testCasesService: CatalogCasesFacade,
    private readonly foldersService: FolderCatalogFacade,
    private readonly usersService: IdentityFacade,
    private readonly systemCredentials: SystemIntegrationCredentialsFacade,
    @InjectRepository(CucumberMigrationSkip)
    private readonly skipRepo: Repository<CucumberMigrationSkip>,
    @InjectRepository(TestCaseMetadata)
    private readonly metaRepo: Repository<TestCaseMetadata>,
    @InjectRepository(Folder)
    private readonly folderRepo: Repository<Folder>,
    @InjectRepository(TestSuite)
    private readonly testSuiteRepo: Repository<TestSuite>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {
    const fallback = this.systemCredentials.cucumber();
    this.fallbackAccessToken = fallback.accessToken;
    this.fallbackClientId = fallback.clientId;
    this.fallbackUid = fallback.uid;

    if (!this.fallbackAccessToken || !this.fallbackClientId || !this.fallbackUid) {
      this.logger.warn(
        'Cucumber Studio env vars not set — CUCUMBER_ACCESS_TOKEN, CUCUMBER_CLIENT_ID, CUCUMBER_UID',
      );
    }
  }

  async isEnabled(userId?: number): Promise<boolean> {
    const creds = await this.resolveCredentials(userId);
    return !!creds;
  }

  private async getCredentials(userId: number): Promise<CucumberCredentials | null> {
    const userCreds = await this.usersService.resolveCucumberCredentials(userId);
    if (userCreds) {
      const complete = toCompleteCredentials({
        accessToken: userCreds.accessToken,
        clientId: userCreds.clientId,
        uid: userCreds.uid,
      });
      if (complete) return complete;
    }

    return toCompleteCredentials({
      accessToken: this.fallbackAccessToken,
      clientId: this.fallbackClientId,
      uid: this.fallbackUid,
    });
  }

  private async resolveCredentials(userId?: number): Promise<CucumberCredentials | null> {
    if (userId) {
      return this.getCredentials(userId);
    }
    return toCompleteCredentials({
      accessToken: this.fallbackAccessToken,
      clientId: this.fallbackClientId,
      uid: this.fallbackUid,
    });
  }

  private async authHeaders(userId?: number): Promise<Record<string, string>> {
    const creds = await this.resolveCredentials(userId);
    return {
      'access-token': creds?.accessToken ?? '',
      client: creds?.clientId ?? '',
      uid: creds?.uid ?? '',
      Accept: 'application/vnd.api+json; version=1',
    };
  }

  private getRawCacheKey(path: string): string {
    return `cucumber:raw:${path}`;
  }

  private getStateGenerationKey(projectId: number, cucumberProjectId: string): string {
    return `cucumber:state:gen:${projectId}:${cucumberProjectId}`;
  }

  private async getStateGeneration(projectId?: number, cucumberProjectId?: string): Promise<number> {
    if (!projectId || !cucumberProjectId) return 0;
    return (await this.cache.get<number>(this.getStateGenerationKey(projectId, cucumberProjectId))) ?? 0;
  }

  private async bumpStateGeneration(projectId: number, cucumberProjectId: string): Promise<void> {
    await this.cache.set(this.getStateGenerationKey(projectId, cucumberProjectId), Date.now(), 3_600_000);
  }

  private async cucumberFetch(path: string, userId?: number): Promise<JsonApiResponse> {
    if (!(await this.isEnabled(userId))) {
      throw new ServiceUnavailableException('Cucumber Studio credentials not configured');
    }

    const cacheKey = this.getRawCacheKey(path);
    const hit = await this.cache.get<JsonApiResponse>(cacheKey);
    if (hit) return hit;

    const url = `${this.baseUrl}${path}`;
    const start = Date.now();
    let res: Response;
    try {
      res = await fetch(url, { headers: await this.authHeaders(userId) });
    } catch (err: any) {
      this.logger.error(`Cucumber Studio request failed: ${url}`, err?.message);
      throw new ServiceUnavailableException('Cucumber Studio is unreachable');
    }
    const ms = Date.now() - start;
    if (!res.ok) {
      this.logger.debug(`GET ${path} → ${res.status} (${ms}ms)`);
      throw new ServiceUnavailableException(
        `Cucumber Studio returned ${res.status} for ${path}`,
      );
    }

    const body = await res.json() as JsonApiResponse;
    await this.cache.set(cacheKey, body, 600_000);
    return body;
  }

  private async getAllFolders(cucumberProjectId: string, userId?: number): Promise<JsonApiResource[]> {
    const body = await this.cucumberFetch(`/api/projects/${cucumberProjectId}/folders`, userId);
    return Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
  }

  private getFolderParentId(folder: JsonApiResource): string | null {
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

  private buildFolderForest(folders: JsonApiResource[]): CucumberFolderNode[] {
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

  private findFolderNodeById(nodes: CucumberFolderNode[], folderId: string): CucumberFolderNode | null {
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

  private async getActionWordsRaw(cucumberProjectId: string, userId?: number): Promise<ActionWordResource[]> {
    const cacheKey = `cucumber:actionwords:raw:${cucumberProjectId}`;
    const hit = await this.cache.get<ActionWordResource[]>(cacheKey);
    if (hit) return hit;

    const body = await this.cucumberFetch(`/api/projects/${cucumberProjectId}/actionwords`, userId);
    const items = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    await this.cache.set(cacheKey, items, 600_000);
    return items as ActionWordResource[];
  }

  private async getParsedActionWordMap(cucumberProjectId: string, userId?: number): Promise<Map<string, ParsedActionWord>> {
    const cacheKey = `cucumber:actionwords:parsed:${cucumberProjectId}`;
    const hit = await this.cache.get<[string, ParsedActionWord][]>(cacheKey);
    if (hit) return new Map(hit);

    const items = await this.getActionWordsRaw(cucumberProjectId, userId);
    const map = new Map<string, ParsedActionWord>();

    for (const item of items) {
      const definition = item.attributes?.definition;
      const name = item.attributes?.name;
      if (!definition || !name) continue;

      const parsed = this.parseActionWordDefinition(item.id, name, definition);
      map.set(parsed.name, parsed);
    }

    await this.cache.set(cacheKey, Array.from(map.entries()), 600_000);
    return map;
  }

  private async getFolderName(
    cucumberProjectId: string,
    folderId: string,
    userId?: number,
  ): Promise<string | null> {
    const folders = await this.getAllFolders(cucumberProjectId, userId);
    const folder = folders.find((item) => item.id === folderId);
    return folder?.attributes?.name ?? null;
  }

  private async getFolderParentMap(cucumberProjectId: string, userId?: number): Promise<Map<string, string | null>> {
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

  private async getImportedScenarioRows(
    testsaurusProjectId: number,
    cucumberProjectId: string,
    scenarioIds: string[],
  ): Promise<ImportedScenarioRow[]> {
    if (!scenarioIds.length) return [];

    return this.metaRepo
      .createQueryBuilder('scenarioMeta')
      .innerJoin(
        TestCaseMetadata,
        'projectMeta',
        'projectMeta.testCaseId = scenarioMeta.testCaseId AND projectMeta.key = :projectKey AND projectMeta.value = :cucumberProjectId',
        {
          projectKey: 'cucumberStudioProjectId',
          cucumberProjectId,
        },
      )
      .innerJoin(
        TestCase,
        'tc',
        'tc.id = scenarioMeta.testCaseId AND tc.projectId = :testsaurusProjectId',
        { testsaurusProjectId },
      )
      .select('scenarioMeta.value', 'scenarioId')
      .addSelect('tc.id', 'testCaseId')
      .where('scenarioMeta.key = :scenarioKey', { scenarioKey: 'cucumberStudioId' })
      .andWhere('scenarioMeta.value IN (:...scenarioIds)', { scenarioIds })
      .getRawMany<ImportedScenarioRow>();
  }

  private async getSkipMaps(testsaurusProjectId: number, cucumberProjectId: string) {
    const rows = await this.skipRepo.find({
      where: { projectId: testsaurusProjectId, cucumberProjectId },
      order: { createdAt: 'ASC' },
    });

    const folderSkips = new Map<string, CucumberMigrationSkip>();
    const scenarioSkips = new Map<string, CucumberMigrationSkip>();

    for (const row of rows) {
      if (row.entityType === 'folder') folderSkips.set(row.entityId, row);
      if (row.entityType === 'scenario') scenarioSkips.set(row.entityId, row);
    }

    return { folderSkips, scenarioSkips };
  }

  private findFolderSkip(
    folderId: string,
    folderParentMap: Map<string, string | null>,
    folderSkips: Map<string, CucumberMigrationSkip>,
  ): { row: CucumberMigrationSkip; mode: 'direct' | 'inherited' } | null {
    let currentId: string | null = folderId;
    let depth = 0;

    while (currentId && depth < MAX_FOLDER_SKIP_DEPTH) {
      const row = folderSkips.get(currentId);
      if (row) {
        return {
          row,
          mode: currentId === folderId ? 'direct' : 'inherited',
        };
      }
      currentId = folderParentMap.get(currentId) ?? null;
      depth++;
    }

    return null;
  }

  private async getScenarioMigrationStates(
    testsaurusProjectId: number,
    cucumberProjectId: string,
    scenarios: Pick<CucumberScenario, 'id' | 'folderId'>[],
  ): Promise<Map<string, CucumberMigrationState>> {
    const importedRows = await this.getImportedScenarioRows(
      testsaurusProjectId,
      cucumberProjectId,
      scenarios.map((scenario) => scenario.id),
    );
    const importedMap = new Map<string, number>();
    for (const row of importedRows) {
      importedMap.set(String(row.scenarioId), Number(row.testCaseId));
    }

    const { folderSkips, scenarioSkips } = await this.getSkipMaps(testsaurusProjectId, cucumberProjectId);
    const folderParentMap =
      folderSkips.size > 0 ? await this.getFolderParentMap(cucumberProjectId) : new Map<string, string | null>();

    const stateMap = new Map<string, CucumberMigrationState>();

    for (const scenario of scenarios) {
      const importedTestCaseId = importedMap.get(scenario.id);
      if (importedTestCaseId) {
        stateMap.set(scenario.id, {
          status: 'imported',
          testsaurusTestCaseId: importedTestCaseId,
        });
        continue;
      }

      const scenarioSkip = scenarioSkips.get(scenario.id);
      if (scenarioSkip) {
        stateMap.set(scenario.id, {
          status: 'skipped',
          skipSource: 'scenario',
          skipMode: 'direct',
          skipReason: scenarioSkip.reason,
        });
        continue;
      }

      const folderSkip = this.findFolderSkip(scenario.folderId, folderParentMap, folderSkips);
      if (folderSkip) {
        stateMap.set(scenario.id, {
          status: 'skipped',
          skipSource: 'folder',
          skipMode: folderSkip.mode,
          skipReason: folderSkip.row.reason,
        });
        continue;
      }

      stateMap.set(scenario.id, { status: 'pending' });
    }

    return stateMap;
  }

  private async annotateFolders(
    folders: CucumberFolder[],
    testsaurusProjectId?: number,
    cucumberProjectId?: string,
  ): Promise<CucumberFolder[]> {
    if (!testsaurusProjectId || !cucumberProjectId || folders.length === 0) return folders;

    const { folderSkips } = await this.getSkipMaps(testsaurusProjectId, cucumberProjectId);
    if (folderSkips.size === 0) return folders;

    const folderParentMap = await this.getFolderParentMap(cucumberProjectId);

    return folders.map((folder) => {
      const folderSkip = this.findFolderSkip(folder.id, folderParentMap, folderSkips);
      if (!folderSkip) {
        return { ...folder, migration: { status: 'pending' } };
      }

      return {
        ...folder,
        migration: {
          status: 'skipped',
          skipSource: 'folder',
          skipMode: folderSkip.mode,
          skipReason: folderSkip.row.reason,
        },
      };
    });
  }

  async listFolders(
    cucumberProjectId: string,
    parentFolderId?: string,
    testsaurusProjectId?: number,
    userId?: number,
  ): Promise<CucumberFolder[]> {
    const path = parentFolderId
      ? `/api/projects/${cucumberProjectId}/folders/${parentFolderId}/children`
      : `/api/projects/${cucumberProjectId}/folders`;

    const gen = await this.getStateGeneration(testsaurusProjectId, cucumberProjectId);
    const cacheKey = testsaurusProjectId
      ? `cucumber:folders:view:${testsaurusProjectId}:${cucumberProjectId}:${parentFolderId ?? 'root'}:v${gen}`
      : null;
    const hit = cacheKey ? await this.cache.get<CucumberFolder[]>(cacheKey) : null;
    if (hit) return hit;

    const body = await this.cucumberFetch(path, userId);
    const items = Array.isArray(body.data) ? body.data : [body.data];

    const folders = items.map((item) => {
      return {
        id: item.id,
        name: item.attributes?.name ?? '',
        parentId: this.getFolderParentId(item),
      };
    });

    const annotated = await this.annotateFolders(folders, testsaurusProjectId, cucumberProjectId);
    if (cacheKey) await this.cache.set(cacheKey, annotated, 300_000);
    return annotated;
  }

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

    const gen = await this.getStateGeneration(testsaurusProjectId, cucumberProjectId);
    const cacheKey = testsaurusProjectId
      ? `cucumber:scenarios:view:${testsaurusProjectId}:${cucumberProjectId}:${folderId ?? 'root'}:${page}:${perPage}:v${gen}`
      : null;
    const hit = cacheKey ? await this.cache.get<CucumberScenariosPage>(cacheKey) : null;
    if (hit) return hit;

    const body = await this.cucumberFetch(
      `/api/projects/${cucumberProjectId}/scenarios?${qs.toString()}`,
      userId,
    );

    const items = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    const included = body.included ?? [];
    const total: number = body.meta?.['total-count'] ?? body.meta?.['record-count'] ?? items.length;
    const scenarios = await this.mapScenarios(items, included, cucumberProjectId, userId);

    const annotatedScenarios =
      testsaurusProjectId
        ? await this.annotateScenarios(testsaurusProjectId, cucumberProjectId, scenarios)
        : scenarios;

    const result = {
      data: annotatedScenarios,
      meta: { total, page, perPage, pages: Math.ceil(total / perPage) || 1 },
    };

    if (cacheKey) await this.cache.set(cacheKey, result, 300_000);
    return result;
  }

  private async filterScenariosByFolder(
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
    const gen = await this.getStateGeneration(testsaurusProjectId, cucumberProjectId);
    const cacheKey = testsaurusProjectId
      ? `cucumber:scenarios:folder:${testsaurusProjectId}:${cucumberProjectId}:${folderId}:${page}:${perPage}:v${gen}`
      : null;
    const hit = cacheKey ? await this.cache.get<CucumberScenariosPage>(cacheKey) : null;
    if (hit) return hit;

    const qs = new URLSearchParams({ include: 'tags' });
    const [body, folderName] = await Promise.all([
      this.cucumberFetch(
        `/api/projects/${cucumberProjectId}/folders/${folderId}/scenarios?${qs.toString()}`,
        userId,
      ),
      this.getFolderName(cucumberProjectId, folderId, userId),
    ]);

    const items = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    const included = body.included ?? [];
    const allScenarios = (await this.mapScenarios(items, included, cucumberProjectId, userId)).map((scenario) => ({
      ...scenario,
      folderId: scenario.folderId || folderId,
      folderName: scenario.folderName ?? folderName,
    }));

    const start = (page - 1) * perPage;
    const paged = allScenarios.slice(start, start + perPage);
    const annotated =
      testsaurusProjectId
        ? await this.annotateScenarios(testsaurusProjectId, cucumberProjectId, paged)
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

  private async searchScenarios(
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
    const gen = await this.getStateGeneration(testsaurusProjectId, cucumberProjectId);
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
      this.cucumberFetch(`/api/projects/${cucumberProjectId}/scenarios?${qs.toString()}`, userId),
      folderId ? this.getFolderParentMap(cucumberProjectId, userId) : Promise.resolve(new Map<string, string | null>()),
    ]);

    const items = Array.isArray(bodyResult.data) ? bodyResult.data : bodyResult.data ? [bodyResult.data] : [];
    const included = bodyResult.included ?? [];
    const allScenarios = await this.mapScenarios(items, included, cucumberProjectId, userId);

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
        ? await this.annotateScenarios(testsaurusProjectId, cucumberProjectId, paged)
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

  private async annotateScenarios(
    testsaurusProjectId: number,
    cucumberProjectId: string,
    scenarios: CucumberScenario[],
  ): Promise<CucumberScenario[]> {
    if (scenarios.length === 0) return scenarios;

    const states = await this.getScenarioMigrationStates(
      testsaurusProjectId,
      cucumberProjectId,
      scenarios.map((scenario) => ({ id: scenario.id, folderId: scenario.folderId })),
    );

    return scenarios.map((scenario) => ({
      ...scenario,
      migration: states.get(scenario.id) ?? { status: 'pending' },
    }));
  }

  async createSkip(
    testsaurusProjectId: number,
    body: { cucumberProjectId: string; entityType: 'folder' | 'scenario'; entityId: string; reason?: string },
    actor: AuditActor,
  ): Promise<CucumberMigrationSkip> {
    const existing = await this.skipRepo.findOne({
      where: {
        projectId: testsaurusProjectId,
        cucumberProjectId: body.cucumberProjectId,
        entityType: body.entityType,
        entityId: body.entityId,
      },
    });

    if (existing) {
      existing.reason = body.reason?.trim() || null;
      existing.actorId = actor.id;
      existing.actorSub = actor.sub;
      const saved = await this.skipRepo.save(existing);
      await this.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
      return saved;
    }

    const saved = await this.skipRepo.save(
      this.skipRepo.create({
        projectId: testsaurusProjectId,
        cucumberProjectId: body.cucumberProjectId,
        entityType: body.entityType,
        entityId: body.entityId,
        reason: body.reason?.trim() || null,
        actorId: actor.id,
        actorSub: actor.sub,
      }),
    );
    await this.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
    return saved;
  }

  async removeSkip(
    testsaurusProjectId: number,
    body: { cucumberProjectId: string; entityType: 'folder' | 'scenario'; entityId: string },
  ): Promise<void> {
    const existing = await this.skipRepo.findOne({
      where: {
        projectId: testsaurusProjectId,
        cucumberProjectId: body.cucumberProjectId,
        entityType: body.entityType,
        entityId: body.entityId,
      },
    });
    if (!existing) return;

    await this.skipRepo.remove(existing);
    await this.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
  }

  private async requireProjectTestSuite(projectId: number, testSuiteId: number): Promise<TestSuite> {
    const suite = await this.testSuiteRepo.findOne({ where: { id: testSuiteId, projectId } });
    if (!suite) throw new NotFoundException(`TestSuite #${testSuiteId} not found`);
    return suite;
  }

  private async requireProjectFolder(projectId: number, folderId: number): Promise<Folder> {
    const folder = await this.folderRepo.findOne({ where: { id: folderId, projectId } });
    if (!folder) throw new NotFoundException(`Folder #${folderId} not found`);
    return folder;
  }

  private normalizeFolderName(name: string): string {
    return name.trim().replace(/\s+/g, ' ').toLowerCase();
  }

  private async findExistingFolder(projectId: number, parentId: number | null, name: string): Promise<Folder | null> {
    const siblings = await this.folderRepo.find({
      where: { projectId, parentId },
    });
    const normalized = this.normalizeFolderName(name);
    return siblings.find((folder) => this.normalizeFolderName(folder.name) === normalized) ?? null;
  }

  private async findOrCreateFolder(projectId: number, testSuiteId: number, parentId: number | null, name: string): Promise<{ folder: Folder; created: boolean }> {
    const trimmedName = name.trim();
    const existing = await this.findExistingFolder(projectId, parentId, trimmedName);
    if (existing) return { folder: existing, created: false };

    const created = await this.folderRepo.save(
      this.folderRepo.create({ projectId, testSuiteId, parentId, name: trimmedName, position: 0 }),
    );
    return { folder: created, created: true };
  }

  private async resolveDestinationBase(
    projectId: number,
    testSuiteId: number,
    destinationParentFolderId?: number | null,
    destinationNewFolderName?: string | null,
  ): Promise<Folder | null> {
    const parentFolder = destinationParentFolderId
      ? await this.requireProjectFolder(projectId, destinationParentFolderId)
      : null;

    if (parentFolder && parentFolder.testSuiteId !== testSuiteId) {
      throw new BadRequestException(
        `Folder #${parentFolder.id} does not belong to test suite #${testSuiteId}`,
      );
    }

    const trimmedNewFolderName = destinationNewFolderName?.trim();
    if (!trimmedNewFolderName) return parentFolder;

    const segments = trimmedNewFolderName.split('/').map((s) => s.trim()).filter(Boolean);
    const { folder } = await this.resolveMirroredFolderPath(
      projectId,
      testSuiteId,
      parentFolder?.id ?? null,
      segments,
    );
    return folder;
  }

  private async resolveMirroredFolderPath(
    projectId: number,
    testSuiteId: number,
    baseFolderId: number | null,
    pathSegments: string[],
  ): Promise<{ folder: Folder | null; created: number; reused: number; folderIds: number[] }> {
    let parentId = baseFolderId;
    let currentFolder: Folder | null = null;
    let created = 0;
    let reused = 0;
    const folderIds: number[] = [];

    for (const rawSegment of pathSegments) {
      const segment = rawSegment.trim();
      if (!segment) continue;
      const { folder, created: wasCreated } = await this.findOrCreateFolder(projectId, testSuiteId, parentId, segment);
      currentFolder = folder;
      parentId = folder.id;
      if (!folderIds.includes(folder.id)) {
        folderIds.push(folder.id);
      }
      if (wasCreated) {
        created++;
      } else {
        reused++;
      }
    }

    return { folder: currentFolder, created, reused, folderIds };
  }

  async importScenarios(
    testsaurusProjectId: number,
    body: CucumberImportBodyDto,
    actor: AuditActor,
  ): Promise<CucumberImportResult> {
    await this.requireProjectTestSuite(testsaurusProjectId, body.testSuiteId);

    if (body.importMode === 'whole-folder-tree') {
      return this.importWholeFolderTree(testsaurusProjectId, body, actor);
    }

    return this.importSelectedScenarios(testsaurusProjectId, body, actor);
  }

  async syncFolderStructure(
    testsaurusProjectId: number,
    body: SyncFolderStructureDto,
    userId?: number,
  ): Promise<{ foldersCreated: number; foldersReused: number; folderIds: number[] }> {
    await this.requireProjectTestSuite(testsaurusProjectId, body.testSuiteId);

    const destinationBase = await this.resolveDestinationBase(
      testsaurusProjectId,
      body.testSuiteId,
      body.destinationParentFolderId,
      body.destinationNewFolderName,
    );

    const allFolders = await this.getAllFolders(body.cucumberProjectId, userId);

    const folderMap = new Map<string, JsonApiResource>();
    for (const folder of allFolders) {
      folderMap.set(folder.id, folder);
    }
    const forest = this.buildFolderForest(allFolders);

    const sourceFolders: CucumberFolderNode[] = [];
    const sourceFolderId = body.sourceFolderId?.trim();
    if (sourceFolderId) {
      if (!folderMap.has(sourceFolderId)) {
        throw new NotFoundException(`Source folder ${sourceFolderId} not found`);
      }
      const sourceNode = this.findFolderNodeById(forest, sourceFolderId);
      if (!sourceNode) {
        throw new NotFoundException(`Source folder ${sourceFolderId} not found`);
      }
      sourceFolders.push(sourceNode);
    } else {
      sourceFolders.push(...forest);
    }

    let foldersCreated = 0;
    let foldersReused = 0;
    const folderIdSet = new Set<number>();

    const syncFolder = async (node: CucumberFolderNode, parentFolderId: number | null) => {
      const folder = node.folder;
      const folderName = folder.attributes?.name ?? '';
      const existing = await this.findExistingFolder(testsaurusProjectId, parentFolderId, folderName);

      let targetFolder: { id: number };
      if (existing) {
        targetFolder = existing;
        foldersReused++;
      } else {
        targetFolder = await this.foldersService.create(
          testsaurusProjectId,
          { name: folderName, testSuiteId: body.testSuiteId, parentId: parentFolderId ?? undefined },
        );
        foldersCreated++;
      }
      folderIdSet.add(targetFolder.id);

      for (const child of node.children) {
        await syncFolder(child, targetFolder.id);
      }
    };

    for (const sourceFolder of sourceFolders) {
      await syncFolder(sourceFolder, destinationBase?.id ?? null);
    }

    return { foldersCreated, foldersReused, folderIds: Array.from(folderIdSet) };
  }

  private async importWholeFolderTree(
    testsaurusProjectId: number,
    body: CucumberImportBodyDto,
    actor: AuditActor,
  ): Promise<CucumberImportResult> {
    const result: CucumberImportResult = {
      imported: 0,
      skipped: 0,
      folderIds: [],
      foldersCreated: 0,
      foldersReused: 0,
      testCasesImported: 0,
      failures: [],
    };

    const sourceFolderId = body.sourceFolderId?.trim();

    const destinationBase = await this.resolveDestinationBase(
      testsaurusProjectId,
      body.testSuiteId,
      body.destinationParentFolderId,
      body.destinationNewFolderName,
    );

    // Get all folders from Cucumber Studio
    const allFolders = await this.getAllFolders(body.cucumberProjectId, actor.id ?? undefined);

    // Build parent-child relationships
    const folderMap = new Map<string, JsonApiResource>();
    for (const folder of allFolders) {
      folderMap.set(folder.id, folder);
    }
    const forest = this.buildFolderForest(allFolders);

    // Determine source folders: either a single source folder or all root folders
    const sourceFolders: CucumberFolderNode[] = [];
    if (sourceFolderId) {
      const sourceNode = this.findFolderNodeById(forest, sourceFolderId);
      if (!sourceNode) {
        throw new NotFoundException(`Source folder ${sourceFolderId} not found`);
      }
      sourceFolders.push(sourceNode);
    } else {
      sourceFolders.push(...forest);
    }

    // Pre-collect all scenarios from the entire subtree to batch migration states
    const scenariosByFolder = new Map<string, CucumberScenario[]>();
    const allScenarios: CucumberScenario[] = [];
    const folderQueue: CucumberFolderNode[] = [...sourceFolders];
    while (folderQueue.length > 0) {
      const node = folderQueue.shift()!;
      const folder = node.folder;
      const scenarios = await this.listScenarios(body.cucumberProjectId, {
        folderId: folder.id,
        perPage: 10000,
        userId: actor.id ?? undefined,
      });
      scenariosByFolder.set(folder.id, scenarios.data);
      allScenarios.push(...scenarios.data);
      folderQueue.push(...node.children);
    }

    const states = await this.getScenarioMigrationStates(
      testsaurusProjectId,
      body.cucumberProjectId,
      allScenarios.map((s) => ({ id: s.id, folderId: s.folderId })),
    );

    const folderIdSet = new Set<number>();

    // Recursively traverse the subtree
    const importFolder = async (node: CucumberFolderNode, parentFolderId: number | null, pathSegments: string[]) => {
      const folder = node.folder;
      let currentPath: string[] = [];
      try {
        const folderName = folder.attributes?.name ?? '';
        currentPath = [...pathSegments, folderName];
        const { folder: targetFolder, created } = await this.findOrCreateFolder(
          testsaurusProjectId,
          body.testSuiteId,
          parentFolderId,
          folderName,
        );

        if (created) {
          result.foldersCreated++;
        } else {
          result.foldersReused++;
        }
        folderIdSet.add(targetFolder.id);

        const scenarios = scenariosByFolder.get(folder.id) ?? [];
        for (const scenario of scenarios) {
          const state = states.get(scenario.id) ?? { status: 'pending' as const };
          if (state.status !== 'pending') {
            result.skipped++;
            continue;
          }

          try {
            await this.importSingleScenario(
              scenario,
              targetFolder.id,
              body.cucumberProjectId,
              new Map(),
              result,
              actor,
              testsaurusProjectId,
            );
          } catch (err: any) {
            result.failures.push({
              scenarioId: scenario.id,
              sourceFolderPath: currentPath,
              message: err?.message ?? 'Unknown error',
            });
          }
        }

        // Recursively process children
        for (const child of node.children) {
          await importFolder(child, targetFolder.id, currentPath);
        }
      } catch (err: any) {
        result.failures.push({
          scenarioId: '',
          sourceFolderPath: currentPath,
          message: `Folder import failed: ${err?.message ?? 'Unknown error'}`,
        });
      }
    };

    for (const sourceFolder of sourceFolders) {
      await importFolder(sourceFolder, destinationBase?.id ?? null, []);
    }

    if (result.imported > 0 || result.skipped > 0) {
      await this.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
    }

    result.folderIds = Array.from(folderIdSet);
    return result;
  }

  private async importSelectedScenarios(
    testsaurusProjectId: number,
    body: CucumberImportBodyDto,
    actor: AuditActor,
  ): Promise<CucumberImportResult> {
    const result: CucumberImportResult = {
      imported: 0,
      skipped: 0,
      folderIds: [],
      foldersCreated: 0,
      foldersReused: 0,
      testCasesImported: 0,
      failures: [],
    };

    const destinationBase = await this.resolveDestinationBase(
      testsaurusProjectId,
      body.testSuiteId,
      body.destinationParentFolderId,
      body.destinationNewFolderName,
    );

    const hydratedTags = await this.hydrateScenarioTags(
      body.cucumberProjectId,
      body.scenarios.map((scenario) => scenario.id),
      actor.id ?? undefined,
    );

    const states = await this.getScenarioMigrationStates(
      testsaurusProjectId,
      body.cucumberProjectId,
      body.scenarios.map((scenario) => ({ id: scenario.id, folderId: scenario.folderId })),
    );

    // Group scenarios by path
    const grouped = new Map<string, CucumberScenario[]>();
    for (const scenario of body.scenarios) {
      const state = states.get(scenario.id) ?? { status: 'pending' as const };
      if (state.status !== 'pending') {
        result.skipped++;
        continue;
      }

      const path = body.scenarioFolderPaths?.[scenario.id] ?? [];
      const key = path.join(PATH_SEPARATOR);
      const bucket = grouped.get(key) ?? [];
      bucket.push(scenario);
      grouped.set(key, bucket);
    }

    const folderIdSet = new Set<number>();

    for (const [key, scenarios] of grouped.entries()) {
      const pathSegments = key ? key.split(PATH_SEPARATOR) : [];
      const { folder: leafFolder, created, reused, folderIds } = await this.resolveMirroredFolderPath(
        testsaurusProjectId,
        body.testSuiteId,
        destinationBase?.id ?? null,
        pathSegments,
      );

      result.foldersCreated += created;
      result.foldersReused += reused;
      for (const id of folderIds) {
        folderIdSet.add(id);
      }

      for (const scenario of scenarios) {
        try {
          await this.importSingleScenario(
            scenario,
            leafFolder?.id ?? destinationBase?.id ?? null,
            body.cucumberProjectId,
            hydratedTags,
            result,
            actor,
            testsaurusProjectId,
          );
        } catch (err: any) {
          result.failures.push({ scenarioId: scenario.id, sourceFolderPath: pathSegments, message: err?.message ?? 'Unknown error' });
        }
      }
    }

    if (result.imported > 0 || result.skipped > 0) {
      await this.bumpStateGeneration(testsaurusProjectId, body.cucumberProjectId);
    }

    result.folderIds = Array.from(folderIdSet);
    return result;
  }

  private async importSingleScenario(
    scenario: CucumberScenario,
    targetFolderId: number | null,
    cucumberProjectId: string,
    hydratedTags: Map<string, CucumberTag[]>,
    result: CucumberImportResult,
    actor: AuditActor,
    testsaurusProjectId: number,
  ): Promise<void> {
    const scenarioTags = scenario.tags?.length ? scenario.tags : (hydratedTags.get(scenario.id) ?? []);
    const automationTestCoverage = this.mapCoverageTagToAutomationStatus(scenarioTags);
    const metadata = this.deduplicateMetadataByKey([
      { key: 'cucumberStudioId', value: scenario.id },
      { key: 'cucumberStudioProjectId', value: cucumberProjectId },
      ...(scenario.folderName ? [{ key: 'cucumberStudioFolder', value: scenario.folderName }] : []),
      ...scenarioTags.map((tag) => ({ key: `cucumber_tag_${tag.key}`, value: tag.value })),
    ]);

    if (targetFolderId !== null) {
      await this.testCasesService.create(targetFolderId, {
        title: scenario.name,
        content: scenario.content,
        status: 'draft',
        priority: normalizePriority(scenario.priority),
        automationTestCoverage,
        metadata,
      }, actor);
    } else {
      await this.testCasesService.createInProjectRoot(testsaurusProjectId, {
        title: scenario.name,
        content: scenario.content,
        status: 'draft',
        priority: normalizePriority(scenario.priority),
        automationTestCoverage,
        metadata,
      }, actor);
    }

    result.imported++;
    result.testCasesImported++;
  }

  private deduplicateMetadataByKey(metadata: Array<{ key: string; value: string }>): Array<{ key: string; value: string }> {
    const seen = new Set<string>();
    const deduped: Array<{ key: string; value: string }> = [];

    for (const item of metadata) {
      if (seen.has(item.key)) continue;
      seen.add(item.key);
      deduped.push(item);
    }

    return deduped;
  }

  private async hydrateScenarioTags(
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

      const body = await this.cucumberFetch(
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

  private mapCoverageTagToAutomationStatus(tags: CucumberTag[]): TestCaseAutomationCoverage {
    const coverageTag = tags.find((tag) => tag.key.toLowerCase() === 'coverage');
    const raw = coverageTag?.value?.trim().toLowerCase() ?? '';

    switch (raw) {
      case 'auto':
        return 'auto';
      case 'modified':
        return 'modified';
      case 'stale':
        return 'stale';
      case 'skipped':
        return 'skipped';
      case 'manual':
      case '':
        return 'manual';
      default:
        return 'other';
    }
  }

  private async mapScenarios(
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

  private async buildScenarioContent(
    attrs: Record<string, any>,
    scenarioName: string,
    actionWords: Map<string, ParsedActionWord>,
  ): Promise<string> {
    const definition = typeof attrs.definition === 'string' ? attrs.definition : '';
    if (definition.trim()) {
      const parsed = this.parseDefinition(definition);
      if (parsed.length > 0) {
        return this.reconstructDefinitionGherkin(parsed, scenarioName, actionWords);
      }
    }

    return this.reconstructGherkin(attrs.steps ?? [], scenarioName);
  }

  private parseActionWordDefinition(
    id: string,
    name: string,
    definition: string,
  ): ParsedActionWord {
    const lines = definition.split(/\r?\n/);
    const firstLine = lines.find((line) => line.trim().length > 0)?.trim() ?? '';
    const headerMatch = firstLine.match(/^actionword\s+'(.+?)'(?:\s+\((.*)\))?\s+do$/i);
    const params = headerMatch?.[2]
      ? this.parseAssignmentList(headerMatch[2])
      : {};
    const steps = this.parseDefinition(definition);

    return {
      id,
      name,
      params,
      steps,
    };
  }

  private parseAssignmentList(input: string): Record<string, string> {
    const result: Record<string, string> = {};
    const parts: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < input.length; i++) {
      const char = input[i];
      const prev = i > 0 ? input[i - 1] : '';

      if (char === '"' && prev !== '\\') {
        inQuotes = !inQuotes;
      }

      if (char === ',' && !inQuotes) {
        if (current.trim()) parts.push(current.trim());
        current = '';
        continue;
      }

      current += char;
    }

    if (current.trim()) parts.push(current.trim());

    for (const part of parts) {
      const eqIndex = part.indexOf('=');
      if (eqIndex === -1) continue;
      const key = part.slice(0, eqIndex).trim();
      let value = part.slice(eqIndex + 1).trim();
      if (value.startsWith('"') && value.endsWith('"')) {
        value = value.slice(1, -1);
      }
      result[key] = value;
    }

    return result;
  }

  private resolveTemplateValue(value: string, bindings: Record<string, string>): string {
    let resolved = value;

    for (const [key, boundValue] of Object.entries(bindings)) {
      const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      resolved = resolved.replace(new RegExp(`"${escaped}"`, 'g'), `"${boundValue}"`);
      resolved = resolved.replace(new RegExp(`\\b${escaped}\\b`, 'g'), boundValue);
    }

    return resolved;
  }

  private renderStepExtras(bindings: Record<string, string>): string[] {
    const lines: string[] = [];
    if (bindings.__datatable) {
      const rows = bindings.__datatable
        .split('\n')
        .map((r) => r.trim())
        .filter((r) => r.length > 0);
      for (const row of rows) {
        lines.push(`  ${row}`);
      }
    }
    if (bindings.__free_text) {
      lines.push(`  """`);
      const freeTextLines = bindings.__free_text.split('\n');
      for (const ftLine of freeTextLines) {
        lines.push(`  ${ftLine}`);
      }
      lines.push(`  """`);
    }
    return lines;
  }

  private renderCallStep(
    keyword: string | undefined,
    stepText: string,
    bindings: Record<string, string>,
  ): string[] {
    return [`${keyword ?? 'When'} ${stepText}`, ...this.renderStepExtras(bindings)];
  }

  private parseDefinition(definition: string): DefinitionStep[] {
    const rawLines = definition.split(/\r?\n/);
    const lines: string[] = [];

    // Accumulate multi-line call statements by tracking parentheses balance
    let buffer = '';
    let parenDepth = 0;
    for (const rawLine of rawLines) {
      const line = rawLine.trim();
      if (!line.length) continue;

      // Start of a call statement that may span multiple lines
      if (!buffer && /^call\b/i.test(line)) {
        buffer = line;
        parenDepth = 0;
        for (const ch of line) {
          if (ch === '(') parenDepth++;
          else if (ch === ')') parenDepth--;
        }
        if (parenDepth <= 0) {
          lines.push(buffer);
          buffer = '';
          parenDepth = 0;
        }
        continue;
      }

      if (buffer) {
        buffer += '\n' + rawLine; // keep original indentation for quoted content
        for (const ch of rawLine) {
          if (ch === '(') parenDepth++;
          else if (ch === ')') parenDepth--;
        }
        if (parenDepth <= 0) {
          lines.push(buffer.trim());
          buffer = '';
          parenDepth = 0;
        }
        continue;
      }

      lines.push(line);
    }
    // If we still have a dangling buffer, push it so it's not lost
    if (buffer) {
      lines.push(buffer.trim());
    }

    const result: DefinitionStep[] = [];

    for (const line of lines) {
      if (/^scenario\b/i.test(line) || /^end$/i.test(line)) {
        continue;
      }

      const actionMatch = line.match(/^step\s+\{action:\s*"(.+?)"\s*\}$/im);
      if (actionMatch) {
        result.push({ kind: 'action', value: actionMatch[1] });
        continue;
      }

      const resultMatch = line.match(/^step\s+\{result:\s*"(.+?)"\s*\}$/im);
      if (resultMatch) {
        result.push({ kind: 'result', value: resultMatch[1] });
        continue;
      }

      // Multiline-safe: use the /s (dotAll) flag so . matches newlines inside the parens
      const callMatch = line.match(/^call(?:\s+(given|when|then|and|but))?\s+'(.+?)'(?:\s+\((.+)\))?$/is);
      if (callMatch) {
        const keyword = callMatch[1]
          ? `${callMatch[1].charAt(0).toUpperCase()}${callMatch[1].slice(1).toLowerCase()}` as 'Given' | 'When' | 'Then' | 'And' | 'But'
          : undefined;
        const callee = callMatch[2];
        const args = callMatch[3]?.trim();
        result.push({
          kind: 'call',
          value: args ? `${callee} (${args})` : callee,
          keyword,
          targetName: callee,
          args: args ? this.parseAssignmentList(args) : {},
        });
        continue;
      }
    }

    return result;
  }

  private reconstructDefinitionGherkin(
    steps: DefinitionStep[],
    scenarioName: string,
    actionWords: Map<string, ParsedActionWord>,
    bindings: Record<string, string> = {},
    depth = 0,
  ): string {
    if (!steps.length) return `  Scenario: ${scenarioName}`;
    if (depth > MAX_ACTION_WORD_EXPANSION_DEPTH) return `  Scenario: ${scenarioName}`;

    const lines: string[] = [`  Scenario: ${scenarioName}`];
    let hasGiven = false;

    for (const step of steps) {
      const value = this.resolveTemplateValue(step.value, bindings).trim();
      if (!value) continue;

      if (/^(Given|When|Then|And|But)\s/i.test(value)) {
        lines.push(`    ${value}`);
        if (/^Given\s/i.test(value)) hasGiven = true;
        continue;
      }

      if (step.kind === 'result') {
        lines.push(`    Then ${value}`);
        continue;
      }

      if (step.kind === 'action') {
        lines.push(`    ${hasGiven ? 'When' : 'Given'} ${value}`);
        hasGiven = true;
        continue;
      }

      const actionWord = actionWords.get(step.targetName);
      const stepBindings: Record<string, string> = { ...bindings };
      for (const [key, rawValue] of Object.entries(step.args)) {
        stepBindings[key] = this.resolveTemplateValue(rawValue, bindings);
      }

      if (!actionWord) {
        const stepLines = this.renderCallStep(
          step.keyword,
          this.resolveTemplateValue(step.targetName, stepBindings),
          stepBindings,
        );
        for (const l of stepLines) {
          lines.push(`    ${l}`);
          if (/^Given\s/i.test(l)) hasGiven = true;
        }
        hasGiven = true;
        continue;
      }

      const childBindings: Record<string, string> = { ...actionWord.params, ...stepBindings };

      const expanded = this.expandActionWord(actionWord, actionWords, childBindings, depth + 1);
      if (expanded.length === 0) {
        const stepLines = this.renderCallStep(
          step.keyword,
          this.resolveTemplateValue(step.targetName, stepBindings),
          stepBindings,
        );
        for (const l of stepLines) {
          lines.push(`    ${l}`);
          if (/^Given\s/i.test(l)) hasGiven = true;
        }
        hasGiven = true;
        continue;
      }
      for (const expandedLine of expanded) {
        if (!expandedLine.trim()) continue;
        lines.push(`    ${expandedLine}`);
        if (/^Given\s/i.test(expandedLine)) hasGiven = true;
      }

      const extras = this.renderStepExtras(stepBindings);
      for (const extra of extras) {
        lines.push(`    ${extra}`);
      }

      hasGiven = true;
    }

    return lines.join('\n');
  }

  private expandActionWord(
    actionWord: ParsedActionWord,
    actionWords: Map<string, ParsedActionWord>,
    bindings: Record<string, string>,
    depth: number,
  ): string[] {
    if (depth > MAX_ACTION_WORD_EXPANSION_DEPTH) return [];

    const lines: string[] = [];

    for (const step of actionWord.steps) {
      const value = this.resolveTemplateValue(step.value, bindings).trim();
      if (!value) continue;

      if (step.kind === 'action') {
        lines.push(`When ${value}`);
        continue;
      }

      if (step.kind === 'result') {
        lines.push(`Then ${value}`);
        continue;
      }

      const nested = actionWords.get(step.targetName);
      const stepBindings: Record<string, string> = { ...bindings };
      for (const [key, rawValue] of Object.entries(step.args)) {
        stepBindings[key] = this.resolveTemplateValue(rawValue, bindings);
      }

      if (!nested) {
        const stepLines = this.renderCallStep(
          step.keyword,
          this.resolveTemplateValue(step.targetName, stepBindings),
          stepBindings,
        );
        lines.push(...stepLines);
        continue;
      }

      const childBindings: Record<string, string> = { ...nested.params, ...stepBindings };

      const nestedLines = this.expandActionWord(nested, actionWords, childBindings, depth + 1);
      if (nestedLines.length === 0) {
        const stepLines = this.renderCallStep(
          step.keyword,
          this.resolveTemplateValue(step.targetName, stepBindings),
          stepBindings,
        );
        lines.push(...stepLines);
        continue;
      }

      lines.push(...nestedLines);
      const extras = this.renderStepExtras(stepBindings);
      if (extras.length > 0) {
        lines.push(...extras);
      }
    }

    return lines;
  }

  private reconstructGherkin(steps: RawStep[], scenarioName: string): string {
    if (!steps?.length) return `  Scenario: ${scenarioName}`;

    const lines: string[] = [`  Scenario: ${scenarioName}`];

    for (const step of steps) {
      if (step.keyword !== undefined && step.value !== undefined) {
        lines.push(`    ${step.keyword} ${step.value}`);
        continue;
      }
      if (step.action) {
        lines.push(`    ${step.action.trim()}`);
      }
      if (step.result) {
        const result = step.result.trim();
        const hasKeyword = /^(Given|When|Then|And|But)\s/i.test(result);
        lines.push(`    ${hasKeyword ? result : `Then ${result}`}`);
      }
    }

    return lines.join('\n');
  }
}
