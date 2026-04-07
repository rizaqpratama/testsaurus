// TEMPORARY — remove when Cucumber Studio migration is complete.

import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CucumberFolder, CucumberScenario, CucumberScenariosPage, CucumberTag } from '@testsaurus/shared';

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

interface RawStep {
  action?: string;
  result?: string;
  keyword?: string;
  value?: string;
}

@Injectable()
export class CucumberImportService {
  private readonly logger = new Logger(CucumberImportService.name);
  private readonly baseUrl = 'https://studio.cucumberstudio.com';
  private readonly accessToken: string | null;
  private readonly clientId: string | null;
  private readonly uid: string | null;

  constructor(private readonly config: ConfigService) {
    this.accessToken = config.get<string>('CUCUMBER_ACCESS_TOKEN') ?? null;
    this.clientId = config.get<string>('CUCUMBER_CLIENT_ID') ?? null;
    this.uid = config.get<string>('CUCUMBER_UID') ?? null;

    if (!this.accessToken || !this.clientId || !this.uid) {
      this.logger.warn(
        'Cucumber Studio not fully configured — CUCUMBER_ACCESS_TOKEN, CUCUMBER_CLIENT_ID, CUCUMBER_UID all required',
      );
    }
  }

  get isEnabled(): boolean {
    return !!(this.accessToken && this.clientId && this.uid);
  }

  private get authHeaders(): Record<string, string> {
    return {
      'access-token': this.accessToken ?? '',
      client: this.clientId ?? '',
      uid: this.uid ?? '',
      Accept: 'application/vnd.api+json; version=1',
    };
  }

  private async cucumberFetch(path: string): Promise<JsonApiResponse> {
    if (!this.isEnabled) {
      throw new ServiceUnavailableException('Cucumber Studio credentials not configured');
    }
    const url = `${this.baseUrl}${path}`;
    const start = Date.now();
    let res: Response;
    try {
      res = await fetch(url, { headers: this.authHeaders });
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
    this.logger.debug(`GET ${path} → ${res.status} (${ms}ms)`);
    return res.json() as Promise<JsonApiResponse>;
  }

  async listFolders(cucumberProjectId: string, parentFolderId?: string): Promise<CucumberFolder[]> {
    const path = parentFolderId
      ? `/api/projects/${cucumberProjectId}/folders/${parentFolderId}/children`
      : `/api/projects/${cucumberProjectId}/folders`;

    const body = await this.cucumberFetch(path);
    const items = Array.isArray(body.data) ? body.data : [body.data];

    return items.map((item) => {
      const parentRel = item.relationships?.parent?.data;
      const parentId = parentRel && !Array.isArray(parentRel) ? parentRel.id : null;
      return {
        id: item.id,
        name: item.attributes?.name ?? '',
        parentId,
      };
    });
  }

  async listScenarios(
    cucumberProjectId: string,
    options: { folderId?: string; page?: number; perPage?: number; search?: string } = {},
  ): Promise<CucumberScenariosPage> {
    const { folderId, page = 1, perPage = 50, search } = options;

    if (search?.trim()) {
      return this.searchScenarios(cucumberProjectId, search.trim(), { folderId, page, perPage });
    }

    const qs = new URLSearchParams({
      include: 'tags,folder',
      'page[number]': String(page),
      'page[size]': String(perPage),
    });
    if (folderId) qs.set('filter[folder-id]', folderId);

    const body = await this.cucumberFetch(
      `/api/projects/${cucumberProjectId}/scenarios?${qs.toString()}`,
    );

    const items = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    const included = body.included ?? [];
    const total: number = body.meta?.['total-count'] ?? body.meta?.['record-count'] ?? items.length;
    const scenarios = this.mapScenarios(items, included);

    return {
      data: scenarios,
      meta: { total, page, perPage, pages: Math.ceil(total / perPage) || 1 },
    };
  }

  private async searchScenarios(
    cucumberProjectId: string,
    search: string,
    options: { folderId?: string; page: number; perPage: number },
  ): Promise<CucumberScenariosPage> {
    const { folderId, page, perPage } = options;

    // Fetch all scenarios in one large page (cap at 1000 for safety)
    const qs = new URLSearchParams({ include: 'tags,folder', 'page[size]': '1000', 'page[number]': '1' });
    const [bodyResult, allFoldersBody] = await Promise.all([
      this.cucumberFetch(`/api/projects/${cucumberProjectId}/scenarios?${qs.toString()}`),
      folderId ? this.cucumberFetch(`/api/projects/${cucumberProjectId}/folders`) : Promise.resolve(null),
    ]);

    const items = Array.isArray(bodyResult.data) ? bodyResult.data : bodyResult.data ? [bodyResult.data] : [];
    const included = bodyResult.included ?? [];
    const allScenarios = this.mapScenarios(items, included);

    // Build folder subtree filter when a starting folder is given
    let subtreeIds: Set<string> | null = null;
    if (folderId && allFoldersBody) {
      const folderItems = Array.isArray(allFoldersBody.data) ? allFoldersBody.data : allFoldersBody.data ? [allFoldersBody.data] : [];
      subtreeIds = this.buildSubtreeIds(folderItems, folderId);
    }

    const q = search.toLowerCase();
    const filtered = allScenarios.filter((s) => {
      if (subtreeIds && !subtreeIds.has(s.folderId)) return false;
      if (s.name.toLowerCase().includes(q)) return true;
      if (s.folderName?.toLowerCase().includes(q)) return true;
      if (s.tags.some((t) => t.key.toLowerCase().includes(q) || t.value.toLowerCase().includes(q))) return true;
      return false;
    });

    const start = (page - 1) * perPage;
    return {
      data: filtered.slice(start, start + perPage),
      meta: {
        total: filtered.length,
        page,
        perPage,
        pages: Math.ceil(filtered.length / perPage) || 1,
      },
    };
  }

  private buildSubtreeIds(folders: JsonApiResource[], rootId: string): Set<string> {
    const ids = new Set<string>([rootId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of folders) {
        const parentData = f.relationships?.parent?.data;
        const parentId = parentData && !Array.isArray(parentData) ? (parentData as any).id : null;
        if (parentId && ids.has(parentId) && !ids.has(f.id)) {
          ids.add(f.id);
          changed = true;
        }
      }
    }
    return ids;
  }

  private mapScenarios(items: JsonApiResource[], included: JsonApiResource[]): CucumberScenario[] {
    const tagMap = new Map<string, CucumberTag>();
    const folderMap = new Map<string, string>();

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

    return items.map((item) => {
      const attrs = item.attributes ?? {};
      const scenarioFolderId = String(attrs['folder-id'] ?? '');

      const tagRels = item.relationships?.tags?.data;
      const tagRelsArray = Array.isArray(tagRels) ? tagRels : tagRels ? [tagRels] : [];
      const tags: CucumberTag[] = tagRelsArray
        .map((ref) => tagMap.get((ref as any).id))
        .filter((t): t is CucumberTag => t !== undefined);

      return {
        id: item.id,
        name: attrs.name ?? '',
        description: attrs.description ?? '',
        folderId: scenarioFolderId,
        folderName: folderMap.get(scenarioFolderId) ?? null,
        content: this.reconstructGherkin(attrs.steps ?? [], attrs.name ?? ''),
        priority: tags.find((t) => t.key === 'priority')?.value ?? null,
        tags,
      };
    });
  }

  private reconstructGherkin(steps: RawStep[], scenarioName: string): string {
    if (!steps?.length) return `  Scenario: ${scenarioName}`;

    const lines: string[] = [`  Scenario: ${scenarioName}`];

    for (const step of steps) {
      // Shape B: explicit keyword + value
      if (step.keyword !== undefined && step.value !== undefined) {
        lines.push(`    ${step.keyword} ${step.value}`);
        continue;
      }
      // Shape A: action contains the full step line (e.g. "Given I am on the login page")
      if (step.action) {
        lines.push(`    ${step.action.trim()}`);
      }
      // Shape A: result is the expected outcome — treat as a Then step if it doesn't start with a keyword
      if (step.result) {
        const result = step.result.trim();
        const hasKeyword = /^(Given|When|Then|And|But)\s/i.test(result);
        lines.push(`    ${hasKeyword ? result : `Then ${result}`}`);
      }
    }

    return lines.join('\n');
  }
}
