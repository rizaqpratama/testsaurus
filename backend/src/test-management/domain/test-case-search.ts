import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { IdentityFacade } from '../../identity/public/identity.facade';
import { IdentityPrincipal as User } from '../../identity/public/identity.types';
import { buildSearchSql, buildSnippet, MatchField, SearchMatch } from '../../test-cases/test-case-search.sql';
import { TestCase } from '../../test-cases/test-case.entity';
import { CatalogCaseSearchInput } from '../public/catalog-cases.types';

/** A test case plus an explanation of why it matched the query. */
export type TestCaseSearchHit = TestCase & { match?: SearchMatch };

type TestCaseSearchResult = {
  data: TestCaseSearchHit[];
  meta: { page: number; limit: number; total: number; pages: number };
};


/** One row of the phase-1 ranking query. */
interface RankedRow {
  id: number;
  m_title: boolean;
  m_content: boolean;
  m_ref: boolean;
  m_folder: boolean;
  matched_tags: string[] | null;
  score: number;
}

@Injectable()
export class TestCaseSearch {
  constructor(@InjectRepository(TestCase) private readonly repo: Repository<TestCase>,
    private readonly dataSource: DataSource, @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly identity: IdentityFacade) {}

  private async getTcGeneration(projectId: number): Promise<number> {
    return (await this.cache.get<number>(`tc:gen:${projectId}`)) ?? 0;
  }

  async search(query: CatalogCaseSearchInput, currentUser: User | null): Promise<TestCaseSearchResult> {
    const { q, tcRef, projectId, folderId, status, priority, automationTestCoverage, tags, metadata, isEmbedded, sortBy, sortDir, page = 1, limit = 20 } = query;
    const offset = (page - 1) * limit;

    // Sorted so ['active','draft'] and ['draft','active'] share a cache entry —
    // they are the same query.
    const keyPart = (values?: string[]) => (values?.length ? values.slice().sort().join(',') : '');

    // Cross-project search is scoped to the caller's memberships, so it depends
    // on the user and is not cached.
    let memberProjectIds: number[] | undefined;
    if (!projectId && currentUser && !currentUser.isSuperAdmin) {
      memberProjectIds = await this.identity.getUserProjectIds(currentUser.id);
      if (memberProjectIds.length === 0) {
        return { data: [], meta: { page, limit, total: 0, pages: 0 } };
      }
    }

    const cacheKey = projectId
      ? `tc:list2:${projectId}:v${await this.getTcGeneration(projectId)}:p${page}:l${limit}` +
        `:q${q ?? ''}:r${tcRef ?? ''}:f${folderId ?? ''}` +
        `:s${keyPart(status)}:pr${keyPart(priority)}:cv${keyPart(automationTestCoverage)}` +
        `:t${keyPart(tags)}` +
        `:m${metadata?.length ? JSON.stringify(metadata) : ''}:ie${isEmbedded ?? ''}` +
        // Hand-built key: sort params MUST appear here or a title-sorted page
        // would be served from a priority-sorted entry.
        `:sb${sortBy ?? ''}:sd${sortDir ?? ''}`
      : null;
    if (cacheKey) {
      const hit = await this.cache.get<TestCaseSearchResult>(cacheKey);
      if (hit) return hit;
    }

    const { countSql, pageSql, params } = buildSearchSql({
      q, tcRef, projectId, folderId, status, priority, automationTestCoverage,
      tags, metadata, isEmbedded, memberProjectIds, sortBy, sortDir,
    });

    const [countRows, rankedRows] = await Promise.all([
      this.dataSource.query<{ total: number }[]>(countSql, params),
      this.dataSource.query<RankedRow[]>(pageSql, [...params, limit, offset]),
    ]);
    const total = Number(countRows[0]?.total ?? 0);

    const data = await this.hydrateSearchHits(rankedRows, q);
    const result = { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };

    if (cacheKey) await this.cache.set(cacheKey, result, 300_000);
    return result;
  }

  private async hydrateSearchHits(rows: RankedRow[], q?: string): Promise<TestCaseSearchHit[]> {
    if (rows.length === 0) return [];

    const entities = await this.repo.find({
      where: { id: In(rows.map((r) => r.id)) },
      relations: ['folder', 'tags', 'metadata'],
    });
    const byId = new Map(entities.map((e) => [e.id, e]));

    const hits: TestCaseSearchHit[] = [];
    for (const row of rows) {
      const entity = byId.get(row.id);
      if (!entity) continue; // deleted between the two queries

      // With no query there is nothing to explain — a filter-only search would
      // otherwise report an empty field list, which the UI reads as a
      // fuzzy-only hit and labels "similar spelling".
      if (!q?.trim()) {
        hits.push(entity as TestCaseSearchHit);
        continue;
      }

      const fields: MatchField[] = [];
      if (row.m_title) fields.push('title');
      if (row.m_content) fields.push('content');
      if (row.m_ref) fields.push('refId');
      if (row.m_folder) fields.push('folder');
      const matchedTags = row.matched_tags ?? [];
      if (matchedTags.length > 0) fields.push('tag');

      const hit = entity as TestCaseSearchHit;
      hit.match = {
        fields,
        score: Number(row.score ?? 0),
        ...(matchedTags.length > 0 ? { tags: matchedTags } : {}),
        ...(row.m_content && q ? { snippet: buildSnippet(entity.content, q) } : {}),
      };
      hits.push(hit);
    }
    return hits;
  }
}
