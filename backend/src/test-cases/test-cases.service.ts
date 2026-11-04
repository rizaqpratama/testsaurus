import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { AuditActor, AuditLogService, computeDiff } from '../audit-log/audit-log.service';
import { getTestCaseGherkinValidationMessage } from '../common/gherkin.utils';
import { normalizeName } from '../common/normalize-name';
import { Folder } from '../folders/folder.entity';
import { IdentityFacade } from '../identity/public/identity.facade';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { Project } from '../projects/project.entity';
import { Tag } from '../tags/tag.entity';
import { bumpTestCaseGeneration, invalidateTestCaseCaches } from '../test-management/domain/test-case-cache';
import { loadTestCase, snapshotTestCase } from '../test-management/domain/test-case-record';
import { CatalogEnrichmentRegistry } from '../test-management/public/catalog-enrichment.registry';
import { CreateTestCaseDto } from './dto/create-test-case.dto';
import { DuplicateTestCaseDto } from './dto/duplicate-test-case.dto';
import { GherkinIssuesQueryDto } from './dto/gherkin-issues-query.dto';
import { TestCaseQueryDto } from './dto/test-case-query.dto';
import { UpdateTestCaseDto } from './dto/update-test-case.dto';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { buildSearchSql, buildSnippet, MatchField, SearchMatch } from './test-case-search.sql';
import { TestCase } from './test-case.entity';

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

export interface TestCaseGherkinIssue {
  testCaseId: number;
  refId: string | null;
  title: string;
  reason: string;
}

@Injectable()
export class TestCasesService {
  constructor(
    @InjectRepository(TestCase)
    private readonly repo: Repository<TestCase>,
    @InjectRepository(TestCaseMetadata)
    private readonly metaRepo: Repository<TestCaseMetadata>,
    @InjectRepository(Tag)
    private readonly tagRepo: Repository<Tag>,
    @InjectRepository(Folder)
    private readonly folderRepo: Repository<Folder>,
    private readonly dataSource: DataSource,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly identity: IdentityFacade,
    private readonly enrichment: CatalogEnrichmentRegistry,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  private async getTcGeneration(projectId: number): Promise<number> {
    return (await this.cache.get<number>(`tc:gen:${projectId}`)) ?? 0;
  }

  private async claimNextRef(projectId: number, em: EntityManager): Promise<{ prefix: string; num: number } | null> {
    const project = await em.findOne(Project, {
      where: { id: projectId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!project?.tcPrefix) return null;
    project.nextRefNumber += 1;
    await em.save(Project, project);
    return { prefix: project.tcPrefix, num: project.nextRefNumber };
  }

  /**
   * The next manual position at the end of a folder (folderId NULL is its own
   * group per project). Callers inside `createTestCase` run this after
   * `claimNextRef` has taken the project's pessimistic_write lock, which
   * serialises concurrent creates and makes MAX+1 race-free there.
   */
  private async nextSequence(
    projectId: number,
    folderId: number | null,
    runner: Pick<EntityManager, 'query'> = this.dataSource,
  ): Promise<number> {
    const rows: { max: string | null }[] = await runner.query(
      `SELECT MAX("sequence") AS max FROM "test_cases"
       WHERE "projectId" = $1 AND "folderId" IS NOT DISTINCT FROM $2`,
      [projectId, folderId],
    );
    return Number(rows[0]?.max ?? 0) + 1;
  }

  private assertValidGherkinContent(content: string): void {
    const message = getTestCaseGherkinValidationMessage(content);
    if (message) {
      throw new BadRequestException(message);
    }
  }

  private async bumpTcGeneration(projectId: number): Promise<void> {
    return bumpTestCaseGeneration(this.cache, projectId);
  }

  /**
   * Clears everything derived from a project's test cases. Kept in one place so
   * the mutation paths cannot drift: `steps:` used to be cleared by create,
   * update and remove but not by the two metadata-only paths, which meant
   * metadata edits left derived caches stale.
   */
  async invalidateProjectCaches(projectId: number): Promise<void> {
    return invalidateTestCaseCaches(this.cache, projectId);
  }

  /**
   * Keyword search, in two phases.
   *
   * Phase 1 ranks with raw SQL and joins no collections; phase 2 hydrates the
   * page by id. Splitting them is what lets `tc.tags` come back complete — the
   * previous single query used `leftJoinAndSelect('tc.tags','tag')` both to
   * hydrate and to filter, so `?tags=smoke` returned each test case with only
   * its `smoke` tag and silently dropped the rest. It also keeps relevance
   * ordering away from TypeORM's skip/take two-query strategy, which cannot
   * order by a computed expression.
   */
  async search(query: TestCaseQueryDto, currentUser: User | null): Promise<TestCaseSearchResult> {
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

  /**
   * Loads full entities for the ranked ids and reattaches match metadata.
   * Relations are loaded with no predicate, so tag lists are complete.
   */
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

  async findByProject(projectId: number, query: TestCaseQueryDto) {
    return this.search({ ...query, projectId }, null);
  }

  async findByFolder(folderId: number, query: TestCaseQueryDto) {
    return this.search({ ...query, folderId }, null);
  }

  async findOne(id: number): Promise<TestCase> {
    return loadTestCase(this.repo, id);
  }

  async createEmbedded(projectId: number, dto: CreateTestCaseDto, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    return this.createTestCase(projectId, null, true, dto, actor);
  }

  async createInProjectRoot(
    projectId: number,
    dto: CreateTestCaseDto,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestCase> {
    return this.createTestCase(projectId, null, false, dto, actor);
  }

  async create(folderId: number, dto: CreateTestCaseDto, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    const folder = await this.folderRepo.findOne({ where: { id: folderId } });
    if (!folder) throw new NotFoundException(`Folder #${folderId} not found`);
    return this.createTestCase(folder.projectId, folderId, false, dto, actor);
  }

  private async createTestCase(
    projectId: number,
    folderId: number | null,
    isEmbedded: boolean,
    dto: CreateTestCaseDto,
    actor: AuditActor,
  ): Promise<TestCase> {
    // Every insert funnels through here — the HTTP routes, the Cucumber import
    // and the AI graph nodes alike — so this is the one place that can
    // guarantee a stored title carries no surrounding whitespace. Resolved
    // before the transaction opens so a blank title costs no DB work.
    const title = normalizeName(dto.title, 'Title');

    this.assertValidGherkinContent(dto.content || '');

    const tags = dto.tagIds?.length
      ? await this.tagRepo.findByIds(dto.tagIds)
      : [];

    const saved = await this.dataSource.transaction(async (em) => {
      const tc = em.create(TestCase, {
        title,
        content: dto.content || '',
        description: dto.description ?? null,
        status: dto.status as any || 'draft',
        priority: dto.priority as any || 'medium',
        automationTestCoverage: dto.automationTestCoverage as any || 'manual',
        isEmbedded,
        folderId,
        projectId,
        tags,
      });

      const created = await em.save(TestCase, tc);
      const ref = await this.claimNextRef(projectId, em);
      created.refId = ref ? `${ref.prefix}-${ref.num}` : `TC-${created.id}`;
      // After claimNextRef: the project lock it takes is what makes this MAX+1
      // safe against a concurrent create in the same folder. The row's own
      // just-inserted 0 never inflates the result.
      created.sequence = await this.nextSequence(projectId, folderId, em);
      await em.save(TestCase, created);

      if (dto.metadata?.length) {
        const metaEntities = dto.metadata.map((m) =>
          em.create(TestCaseMetadata, { ...m, testCaseId: created.id }),
        );
        await em.save(TestCaseMetadata, metaEntities);
      }

      return created;
    });

    const result = await this.findOne(saved.id);
    await this.invalidateProjectCaches(result.projectId);
    this.enrichment.scheduleEmbed(result.id);
    if (!isEmbedded) {
      this.enrichment.warnDuplicate(result.id, result.content, result.projectId);
    }
    this.auditLog?.log('TestCase', result.id, result.projectId, 'created', actor, { after: snapshotTestCase(result) });
    return result;
  }

  /**
   * Copies a test case under a caller-chosen title, into `dto.folderId` when
   * given and into the source's own folder otherwise. Everything except
   * identity (id/refId) travels with the copy; a fresh refId is claimed by the
   * create path.
   */
  async duplicate(id: number, dto: DuplicateTestCaseDto, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    const source = await this.findOne(id);
    if (source.isEmbedded) {
      throw new BadRequestException('Embedded scenarios cannot be duplicated');
    }

    let targetProjectId = source.projectId;
    let targetFolderId = source.folderId;
    if (dto.folderId !== undefined && dto.folderId !== null) {
      const folder = await this.folderRepo.findOne({ where: { id: dto.folderId } });
      if (!folder) throw new NotFoundException(`Folder #${dto.folderId} not found`);
      // refIds are claimed per project, so a copy that hops projects would take
      // a number from a sequence its source never belonged to.
      if (folder.projectId !== source.projectId) {
        throw new BadRequestException('Cannot duplicate a test case into another project');
      }
      targetProjectId = folder.projectId;
      targetFolderId = folder.id;
    }

    const payload: CreateTestCaseDto = {
      title: dto.title,
      content: source.content,
      description: source.description ?? undefined,
      status: source.status,
      priority: source.priority,
      automationTestCoverage: source.automationTestCoverage,
      metadata: source.metadata?.map((m) => ({ key: m.key, value: m.value })) ?? [],
      tagIds: source.tags?.map((t) => t.id) ?? [],
    };
    return this.createTestCase(targetProjectId, targetFolderId, false, payload, actor);
  }

  async update(
    id: number,
    dto: UpdateTestCaseDto,
    actor: AuditActor = { id: null, sub: null },
    auditExtras?: Record<string, unknown>,
  ): Promise<TestCase> {
    const tc = await this.findOne(id);
    const before = snapshotTestCase(tc);
    const d = dto as any;

    // Ahead of the before/after diff below, so an edit that only adds or removes
    // surrounding whitespace comes out as no change and writes no audit entry.
    if (d.title !== undefined) {
      d.title = normalizeName(d.title, 'Title');
    }

    if (d.content !== undefined) {
      this.assertValidGherkinContent(d.content);
    }

    if (d.folderId !== undefined && d.folderId !== tc.folderId) {
      const newFolder = await this.folderRepo.findOne({ where: { id: d.folderId } });
      if (!newFolder) throw new NotFoundException(`Folder #${d.folderId} not found`);
      d.projectId = newFolder.projectId;
      // Append to the target folder's end — the stale sequence from the old
      // folder would otherwise drop the case at an arbitrary mid-list spot.
      d.sequence = await this.nextSequence(newFolder.projectId, newFolder.id);
      tc.folder = newFolder;
    }

    if (d.tagIds !== undefined) {
      tc.tags = d.tagIds.length
        ? await this.tagRepo.findByIds(d.tagIds)
        : [];
    }

    if (d.metadata !== undefined) {
      await this.metaRepo.delete({ testCaseId: id });
      if (d.metadata.length) {
        const metaEntities = d.metadata.map((m: any) =>
          this.metaRepo.create({ ...m, testCaseId: id }),
        );
        await this.metaRepo.save(metaEntities);
      }
      // Remove the relation from the entity so TypeORM's cascade skips it entirely
      delete (tc as any).metadata;
    }

    const { metadata: _meta, tagIds: _tags, ...rest } = d;
    Object.assign(tc, rest);
    await this.repo.save(tc);

    const updated = await this.findOne(id);
    await this.invalidateProjectCaches(updated.projectId);
    const contentChanged = rest.title !== undefined || rest.content !== undefined;
    if (contentChanged) {
      this.enrichment.scheduleEmbed(updated.id);
    }
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, {
        before,
        after,
        changes,
        ...auditExtras,
      });
    }
    return updated;
  }

  async remove(id: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const tc = await this.findOne(id);
    const before = snapshotTestCase(tc);
    const { id: tcId, projectId } = tc;
    await this.repo.remove(tc);
    await this.invalidateProjectCaches(projectId);
    this.auditLog?.log('TestCase', tcId, projectId, 'deleted', actor, { before });
  }

  private gherkinIssueMatchesQuery(issue: TestCaseGherkinIssue, q: string): boolean {
    const haystack = [issue.refId, issue.title, issue.reason, String(issue.testCaseId)]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }

  private async collectGherkinIssueForCase(projectId: number, testCaseId: number): Promise<TestCaseGherkinIssue[]> {
    try {
      const testCase = await this.findOne(testCaseId);
      if (testCase.projectId !== projectId || testCase.isEmbedded) return [];
      const reason = getTestCaseGherkinValidationMessage(testCase.content ?? '');
      if (!reason) return [];
      return [{
        testCaseId: testCase.id,
        refId: testCase.refId ?? null,
        title: testCase.title,
        reason,
      }];
    } catch {
      return [];
    }
  }

  private inferGherkinFocusCaseId(query: GherkinIssuesQueryDto): number | undefined {
    if (query.testCaseId) return query.testCaseId;
    const hasStructuralFilters =
      (query.status?.length ?? 0) > 0
      || (query.priority?.length ?? 0) > 0
      || (query.automationTestCoverage?.length ?? 0) > 0
      || (query.tags?.length ?? 0) > 0
      || (query.metadata?.length ?? 0) > 0;
    if (hasStructuralFilters) return undefined;
    const trimmed = (query.q ?? '').trim();
    if (/^\d+$/.test(trimmed)) return Number(trimmed);
    return undefined;
  }

  async scanGherkinIssues(
    projectId: number,
    query: GherkinIssuesQueryDto = new GherkinIssuesQueryDto(),
  ): Promise<{ data: TestCaseGherkinIssue[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const page = query.page && query.page >= 1 ? query.page : 1;
    const limit = query.limit && query.limit >= 1 && query.limit <= 200 ? query.limit : 100;
    const q = (query.q ?? '').trim().toLowerCase();
    const focusCaseId = this.inferGherkinFocusCaseId(query);

    if (focusCaseId) {
      let issues = await this.collectGherkinIssueForCase(projectId, focusCaseId);
      if (q && String(focusCaseId) !== (query.q ?? '').trim()) {
        issues = issues.filter((issue) => this.gherkinIssueMatchesQuery(issue, q));
      }
      const total = issues.length;
      const pages = total === 0 ? 0 : Math.ceil(total / limit);
      const safePage = pages === 0 ? 1 : Math.min(page, pages);
      const start = (safePage - 1) * limit;
      return {
        data: issues.slice(start, start + limit),
        meta: { page: safePage, limit, total, pages },
      };
    }

    const { data: cases } = await this.search(
      {
        projectId,
        q: query.q,
        status: query.status,
        priority: query.priority,
        automationTestCoverage: query.automationTestCoverage,
        tags: query.tags,
        metadata: query.metadata,
        isEmbedded: false,
        page: 1,
        limit: 100_000,
      },
      null,
    );

    let issues: TestCaseGherkinIssue[] = [];
    for (const testCase of cases) {
      const reason = getTestCaseGherkinValidationMessage(testCase.content ?? '');
      if (reason) {
        issues.push({
          testCaseId: testCase.id,
          refId: testCase.refId ?? null,
          title: testCase.title,
          reason,
        });
      }
    }

    if (q) {
      issues = issues.filter((issue) => this.gherkinIssueMatchesQuery(issue, q));
    }

    const total = issues.length;
    const pages = total === 0 ? 0 : Math.ceil(total / limit);
    const safePage = pages === 0 ? 1 : Math.min(page, pages);
    const start = (safePage - 1) * limit;
    const data = issues.slice(start, start + limit);

    return { data, meta: { page: safePage, limit, total, pages } };
  }

  // ── Private helpers ────────────────────────────────────────────────────────



}
