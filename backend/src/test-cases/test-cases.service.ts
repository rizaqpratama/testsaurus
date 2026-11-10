import { Injectable, NotFoundException, BadRequestException, Optional, Inject, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager, In, Not } from 'typeorm';
import { TestCase } from './test-case.entity';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import { Folder } from '../folders/folder.entity';
import { Project } from '../projects/project.entity';
import { ProjectMember } from '../users/project-member.entity';
import { User } from '../users/user.entity';
import { CreateTestCaseDto } from './dto/create-test-case.dto';
import { UpdateTestCaseDto } from './dto/update-test-case.dto';
import { DuplicateTestCaseDto } from './dto/duplicate-test-case.dto';
import { BulkTagMode, BulkTestCaseTagsDto } from './dto/bulk-test-case-tags.dto';
import { TestCaseQueryDto } from './dto/test-case-query.dto';
import { GherkinIssuesQueryDto } from './dto/gherkin-issues-query.dto';
import { EmbeddingService, SimilarTestCase } from '../embedding/embedding.service';
import { SemanticSearchService } from '../embedding/semantic-search.service';
import { parseGherkin, generateFingerprint } from '../embedding/gherkin-parser';
import { AuditLogService, AuditActor, computeDiff } from '../audit-log/audit-log.service';
import { TestCaseTrashService } from './test-case-trash.service';
import { normalizeName } from '../common/normalize-name';
import { getTestCaseGherkinValidationMessage } from '../common/gherkin.utils';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { buildSearchSql, buildSnippet, MatchField, SearchMatch } from './test-case-search.sql';
import { TestCaseTitleConflict } from '@testsaurus/shared';

/** A test case plus an explanation of why it matched the query. */
export type TestCaseSearchHit = TestCase & { match?: SearchMatch };

type TestCaseSearchResult = {
  data: TestCaseSearchHit[];
  meta: { page: number; limit: number; total: number; pages: number };
};

/** Metadata key and the values recorded against it, for filter autocomplete. */
export interface MetadataKeySuggestion {
  key: string;
  values: string[];
}

/** Per-key cap on suggested values; free text is still accepted. */
const METADATA_VALUE_SUGGESTION_LIMIT = 100;

/** The form names the first conflict and counts the rest, so a few is plenty. */
const TITLE_CONFLICT_LIMIT = 5;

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

function sameTagIds(left: Tag[], right: Tag[]): boolean {
  if (left.length !== right.length) return false;
  const ids = new Set(left.map((tag) => tag.id));
  return right.every((tag) => ids.has(tag.id));
}

function nextTagSet(mode: BulkTagMode, current: Tag[], chosen: Tag[]): Tag[] {
  if (mode === 'replace') return chosen;
  if (mode === 'append') {
    const have = new Set(current.map((tag) => tag.id));
    return [...current, ...chosen.filter((tag) => !have.has(tag.id))];
  }
  const drop = new Set(chosen.map((tag) => tag.id));
  return current.filter((tag) => !drop.has(tag.id));
}

function snapshotTestCase(tc: TestCase): Record<string, any> {
  return {
    title: tc.title,
    content: tc.content,
    description: tc.description ?? null,
    status: tc.status,
    priority: tc.priority,
    automationTestCoverage: tc.automationTestCoverage,
    folderId: tc.folderId,
    projectId: tc.projectId,
    isEmbedded: tc.isEmbedded,
    tags: tc.tags?.map((t) => t.name) ?? [],
    metadata:
      tc.metadata?.map((item) => ({
        key: item.key,
        value: item.value,
      })) ?? [],
  };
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
    @Optional() private readonly embeddingService?: EmbeddingService,
    @Optional() private readonly semanticSearchService?: SemanticSearchService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly trashService?: TestCaseTrashService,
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
    await this.cache.set(`tc:gen:${projectId}`, Date.now(), 3_600_000);
  }

  /**
   * Clears everything derived from a project's test cases. Kept in one place so
   * the mutation paths cannot drift: `steps:` used to be cleared by create,
   * update and remove but not by the two metadata-only paths, which meant
   * metadata edits left derived caches stale.
   */
  async invalidateProjectCaches(projectId: number): Promise<void> {
    await Promise.all([
      this.cache.del(`steps:${projectId}`),
      this.cache.del(`metadata-keys:${projectId}`),
      this.bumpTcGeneration(projectId),
    ]);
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
      const memberships = await this.dataSource
        .getRepository(ProjectMember)
        .find({ where: { userId: currentUser.id }, select: ['projectId'] });
      memberProjectIds = memberships.map((m) => m.projectId);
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
    const tc = await this.repo.findOne({
      where: { id },
      relations: ['folder', 'folder.parent', 'folder.parent.parent', 'tags', 'metadata'],
    });
    if (!tc) throw new NotFoundException(`Test case #${id} not found`);
    return tc;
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
    this.embeddingService?.scheduleEmbed(result.id);
    if (!isEmbedded) {
      this.checkAndWarnDuplicate(result.id, result.content, result.projectId);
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
      this.embeddingService?.scheduleEmbed(updated.id);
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

  /**
   * Title and content of every embedded scenario, trashed ones included, trashed
   * first so a live scenario with the same title wins when callers key by title.
   */
  async listEmbeddedStepSource(projectId: number): Promise<{ title: string; content: string; deletedAt: Date | null }[]> {
    const rows = await this.repo.find({
      where: { projectId, isEmbedded: true },
      select: ['id', 'title', 'content', 'deletedAt'],
      withDeleted: true,
    });
    return rows
      .sort((a, b) => Number(b.deletedAt != null) - Number(a.deletedAt != null))
      .map(({ title, content, deletedAt }) => ({ title, content, deletedAt }));
  }

  /**
   * Deleting moves the case to the project Trash (see TestCaseTrashService);
   * `confirm` is required when the case is used by a test run.
   */
  async remove(id: number, actor: AuditActor = { id: null, sub: null }, confirm?: string): Promise<void> {
    const tc = await this.findOne(id);
    if (this.trashService) {
      await this.trashService.trash(tc.projectId, [tc.id], actor, confirm);
      return;
    }
    const before = snapshotTestCase(tc);
    const { id: tcId, projectId } = tc;
    await this.repo.remove(tc);
    await this.invalidateProjectCaches(projectId);
    this.auditLog?.log('TestCase', tcId, projectId, 'deleted', actor, { before });
  }

  async upsertMetadata(
    id: number,
    items: { key: string; value: string }[],
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestCaseMetadata[]> {
    const tc = await this.findOne(id);
    const before = snapshotTestCase(tc);
    await this.metaRepo.delete({ testCaseId: id });
    let saved: TestCaseMetadata[] = [];
    if (items.length) {
      const entities = items.map((m) =>
        this.metaRepo.create({ ...m, testCaseId: id }),
      );
      saved = await this.metaRepo.save(entities);
    }

    const updated = await this.findOne(id);
    await this.invalidateProjectCaches(updated.projectId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }

    return saved;
  }

  async deleteMetadataKey(id: number, key: string, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const tc = await this.findOne(id);
    const before = snapshotTestCase(tc);
    await this.metaRepo.delete({ testCaseId: id, key });
    const updated = await this.findOne(id);
    await this.invalidateProjectCaches(updated.projectId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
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

  async addTag(testCaseId: number, tagId: number, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    const tc = await this.findOne(testCaseId);
    const before = snapshotTestCase(tc);
    const tag = await this.tagRepo.findOne({ where: { id: tagId } });
    if (!tag) throw new NotFoundException(`Tag #${tagId} not found`);
    if (!tc.tags.find((t) => t.id === tagId)) {
      tc.tags.push(tag);
      await this.repo.save(tc);
      // Search now matches on tag names, so cached lists must be invalidated.
      await this.bumpTcGeneration(tc.projectId);
    }
    const updated = await this.findOne(testCaseId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }

  async removeTag(testCaseId: number, tagId: number, actor: AuditActor = { id: null, sub: null }): Promise<TestCase> {
    const tc = await this.findOne(testCaseId);
    const before = snapshotTestCase(tc);
    tc.tags = tc.tags.filter((t) => t.id !== tagId);
    await this.repo.save(tc);
    await this.bumpTcGeneration(tc.projectId);
    const updated = await this.findOne(testCaseId);
    const after = snapshotTestCase(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestCase', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }

  /**
   * Distinct metadata keys in a project, each with the values recorded against
   * it, for the search dialog's filter autocomplete.
   *
   * Values are capped per key so one high-cardinality key (an id, a timestamp)
   * cannot bloat the payload — the control is a suggestion aid, not an
   * exhaustive list, and free text is always accepted.
   */
  /**
   * Existing test cases in this project whose title matches `title` exactly,
   * ignoring case and surrounding whitespace. Backs the soft duplicate-name
   * warning on the test case form — it never blocks a write.
   *
   * Deliberately not routed through `search()`: `q` there is a fuzzy
   * multi-field ILIKE + trigram match whose results are ranked, paginated and
   * cached per project generation, so a per-keystroke probe would both miss
   * exact matches beyond the first page and pollute the list cache.
   *
   * Embedded scenarios are excluded — they are a separate namespace, keyed by
   * title for `call("…")` resolution, and have their own form.
   */
  async findTitleConflicts(
    projectId: number,
    title: string,
    excludeId?: number,
  ): Promise<TestCaseTitleConflict[]> {
    const normalized = title?.trim() ?? '';
    if (!normalized) return [];

    const qb = this.repo
      .createQueryBuilder('tc')
      .select(['tc.id', 'tc.refId', 'tc.title'])
      .where('tc."projectId" = :projectId', { projectId })
      .andWhere('LOWER(BTRIM(tc."title")) = LOWER(BTRIM(:title))', { title: normalized })
      .andWhere('tc."isEmbedded" = false')
      .orderBy('tc."id"', 'ASC')
      .limit(TITLE_CONFLICT_LIMIT);

    if (Number.isInteger(excludeId)) {
      qb.andWhere('tc."id" != :excludeId', { excludeId });
    }

    const rows = await qb.getMany();
    return rows.map((tc) => ({ id: tc.id, refId: tc.refId ?? null, title: tc.title }));
  }

  async getProjectMetadataKeys(projectId: number): Promise<MetadataKeySuggestion[]> {
    const cacheKey = `metadata-keys:${projectId}`;
    const hit = await this.cache.get<MetadataKeySuggestion[]>(cacheKey);
    if (hit) return hit;

    const rows = await this.dataSource.query<{ key: string; value: string }[]>(
      `SELECT m."key" AS key, m."value" AS value
       FROM "test_case_metadata" m
       JOIN "test_cases" tc ON tc."id" = m."testCaseId"
       WHERE tc."projectId" = $1 AND tc."deletedAt" IS NULL
       GROUP BY m."key", m."value"
       ORDER BY m."key" ASC, m."value" ASC`,
      [projectId],
    );

    const byKey = new Map<string, string[]>();
    for (const row of rows) {
      const values = byKey.get(row.key) ?? [];
      if (values.length < METADATA_VALUE_SUGGESTION_LIMIT && row.value !== null) {
        values.push(row.value);
      }
      byKey.set(row.key, values);
    }

    const result = [...byKey.entries()].map(([key, values]) => ({ key, values }));
    await this.cache.set(cacheKey, result, 900_000);
    return result;
  }

  async getProjectSteps(projectId: number): Promise<string[]> {
    const cacheKey = `steps:${projectId}`;
    const hit = await this.cache.get<string[]>(cacheKey);
    if (hit) return hit;

    const rows = await this.repo.find({
      where: { projectId },
      select: ['content'],
    });

    const stepPattern = /^\s*(Given|When|Then|And|But)\s+.+/i;
    const seen = new Set<string>();

    for (const row of rows) {
      if (!row.content) continue;
      for (const line of row.content.split('\n')) {
        if (stepPattern.test(line)) {
          seen.add(line.trim());
        }
      }
    }

    const result = Array.from(seen).sort();
    await this.cache.set(cacheKey, result, 900_000);
    return result;
  }

  async findSimilar(id: number, limit: number): Promise<SimilarTestCase[]> {
    const tc = await this.findOne(id);
    if (!this.semanticSearchService?.isEnabled) return [];
    try {
      const results = await this.semanticSearchService.findSimilar(id, tc.projectId, Math.min(limit, 50));
      // r.testCase.similarity already contains the Jaccard-blended score from rerankWithJaccard
      return results.map((r) => ({ ...r.testCase }));
    } catch (err: any) {
      this.logger.error(`findSimilar TC-${id}: ${err?.message ?? err}`, err?.stack);
      return [];
    }
  }

  /** Filters mirror the keyword search, so the ⌘K controls mean the same in both modes. */
  async searchSemantic(
    projectId: number,
    query: string,
    limit: number,
    filters: {
      tags?: string[];
      status?: string[];
      priority?: string[];
      automationTestCoverage?: string[];
      folderId?: number;
      metadata?: { key: string; value: string }[];
    } = {},
  ): Promise<SimilarTestCase[]> {
    if (!this.semanticSearchService?.isEnabled) return [];
    const results = await this.semanticSearchService.search({
      query: query.trim(),
      projectId,
      ...filters,
      topK: Math.min(limit, 50),
    });
    return results.map((r) => ({ ...r.testCase, similarity: r.vectorScore }));
  }

  /**
   * Rewrites the manual order of a folder from a complete, explicitly ordered
   * id list — the drag-and-drop write path.
   *
   * The list must be the folder's entire membership: a partial list would
   * leave unmentioned cases with stale numbers interleaved through the new
   * order, which reads as silent corruption. The frontend always has the full
   * list, so completeness costs it nothing.
   */
  async reorderFolderTestCases(
    folderId: number,
    orderedIds: number[],
    actor: AuditActor = { id: null, sub: null },
  ): Promise<{ reordered: number }> {
    const folder = await this.folderRepo.findOne({ where: { id: folderId } });
    if (!folder) throw new NotFoundException(`Folder #${folderId} not found`);

    await this.dataSource.transaction(async (em) => {
      // Same lock as create takes via claimNextRef, so a reorder cannot
      // interleave with a concurrent create's MAX+1.
      await em.findOne(Project, {
        where: { id: folder.projectId },
        lock: { mode: 'pessimistic_write' },
      });

      const current = await em.find(TestCase, {
        where: { folderId },
        select: ['id'],
      });
      const currentIds = new Set(current.map((tc) => tc.id));
      const seen = new Set<number>();
      for (const id of orderedIds) {
        if (!currentIds.has(id)) {
          throw new BadRequestException(`Test case #${id} is not in folder #${folderId}`);
        }
        if (seen.has(id)) {
          throw new BadRequestException(`Test case #${id} appears more than once`);
        }
        seen.add(id);
      }
      if (seen.size !== currentIds.size) {
        throw new BadRequestException(
          `Expected all ${currentIds.size} test cases of folder #${folderId}, got ${seen.size}`,
        );
      }

      // One statement; positions are 1-based to match append-on-create.
      await em.query(
        `UPDATE "test_cases" tc
         SET "sequence" = ord.pos
         FROM unnest($1::int[]) WITH ORDINALITY AS ord(id, pos)
         WHERE tc."id" = ord.id`,
        [orderedIds],
      );
    });

    // Reordered lists are cached for 5 minutes otherwise.
    await this.bumpTcGeneration(folder.projectId);
    // One folder-level entry, not N per-case entries — the action is "the
    // folder was rearranged", and sequence is deliberately absent from
    // snapshotTestCase so reorders never flood per-case history.
    this.auditLog?.log('Folder', folder.id, folder.projectId, 'updated', actor, {
      changes: { testCaseOrder: { to: orderedIds } },
    });
    return { reordered: orderedIds.length };
  }

  async syncRefIds(projectId: number, actor: AuditActor = { id: null, sub: null }) {
    const result = await this.dataSource.transaction(async (em) => {
      const project = await em.findOne(Project, {
        where: { id: projectId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!project) throw new NotFoundException(`Project #${projectId} not found`);

      const prefix = project.tcPrefix ?? 'TC';
      const testCases = await em.find(TestCase, {
        where: { projectId },
        select: ['id', 'refId'],
        order: { id: 'ASC' },
      });

      // Reserve existing owners before planning any rewrites. Otherwise an
      // old-prefix claimant encountered first can steal an already-synced ref.
      // Sort locally too so duplicate claimants have a stable winner.
      testCases.sort((a, b) => a.id - b.id);
      const targetFor = (tc: { id: number; refId: string | null }) => {
        const suffix = tc.refId?.match(/-(\d+)$/);
        return `${prefix}-${suffix ? Number(suffix[1]) : tc.id}`;
      };
      const targetRefIds = new Set(testCases
        .filter((tc) => tc.refId === targetFor(tc))
        .map((tc) => tc.refId!));
      const planned: { id: number; from: string | null; to: string; num: number }[] = [];
      const conflicts: { id: number; refId: string | null; target: string; reason: string }[] = [];
      let alreadySynced = 0;

      for (const tc of testCases) {
        // Keep the numeric part of the existing refId; fall back to the row id
        // (matches the `TC-${id}` default used at creation time)
        const suffix = tc.refId?.match(/-(\d+)$/);
        const num = suffix ? Number(suffix[1]) : tc.id;
        const target = `${prefix}-${num}`;
        if (tc.refId === target) {
          alreadySynced++;
          targetRefIds.add(target);
          continue;
        }
        if (targetRefIds.has(target)) {
          conflicts.push({ id: tc.id, refId: tc.refId, target, reason: 'duplicate ref number within project' });
          continue;
        }
        targetRefIds.add(target);
        planned.push({ id: tc.id, from: tc.refId, to: target, num });
      }

      // refId is globally unique, so a target may already be taken by another project
      if (planned.length) {
        const external = await em.find(TestCase, {
          where: { refId: In(planned.map((p) => p.to)), projectId: Not(projectId) },
          select: ['refId'],
        });
        if (external.length) {
          const taken = new Set(external.map((tc) => tc.refId));
          for (let i = planned.length - 1; i >= 0; i--) {
            if (taken.has(planned[i].to)) {
              const p = planned[i];
              conflicts.push({ id: p.id, refId: p.from, target: p.to, reason: 'ref id in use by another project' });
              planned.splice(i, 1);
            }
          }
        }
      }

      if (planned.length) {
        // Clear first so intermediate states never violate the unique constraint
        // (e.g. a case taking over a refId another case is about to give up)
        await em.update(TestCase, { id: In(planned.map((p) => p.id)) }, { refId: null });
        for (const p of planned) {
          await em.update(TestCase, { id: p.id }, { refId: p.to });
        }
      }

      // Keep the counter ahead of every synced number so future creates don't collide
      if (project.tcPrefix) {
        const maxNum = Math.max(0, ...testCases.map((tc) => {
          const p = planned.find((pl) => pl.id === tc.id);
          if (p) return p.num;
          const suffix = tc.refId?.match(/-(\d+)$/);
          return suffix ? Number(suffix[1]) : 0;
        }));
        if (maxNum > project.nextRefNumber) {
          project.nextRefNumber = maxNum;
          await em.save(Project, project);
        }
      }

      return {
        projectId,
        refIdPrefix: prefix,
        total: testCases.length,
        updated: planned.length,
        alreadySynced,
        conflicts,
        changes: planned.map(({ id, from, to }) => ({ id, from, to })),
      };
    });

    if (result.updated > 0) {
      await this.bumpTcGeneration(projectId);
      for (const c of result.changes) {
        this.auditLog?.log('TestCase', c.id, projectId, 'updated', actor, {
          changes: { refId: { old: c.from, new: c.to } },
        });
      }
    }

    const { changes: _changes, ...summary } = result;
    return summary;
  }

  async reembedProject(projectId: number) {
    if (!this.embeddingService?.isEnabled) {
      return { total: 0, succeeded: 0, failed: 0, message: 'Embedding service not available' };
    }
    return this.embeddingService.reembedProject(projectId);
  }

  /** Embeds only the project's test cases that have no vector yet. */
  async embedMissing(projectId: number) {
    if (!this.embeddingService?.isEnabled) {
      return { total: 0, succeeded: 0, failed: 0, message: 'Embedding service not available' };
    }
    return this.embeddingService.embedMissing(projectId);
  }

  /**
   * Sets tags on many cases in this project. The whole request is one
   * transaction: a missing or foreign id rejects before any join row changes.
   * Cache invalidation stays outside the transaction so a rollback cannot
   * publish a generation the database never committed.
   */
  async applyBulkTags(
    projectId: number,
    dto: BulkTestCaseTagsDto,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<{ updated: number }> {
    const testCaseIds = [...new Set(dto.testCaseIds)];
    const tagIds = [...new Set(dto.tagIds)];
    if (testCaseIds.length === 0) {
      throw new BadRequestException('Select at least one test case');
    }
    if (dto.mode !== 'replace' && tagIds.length === 0) {
      throw new BadRequestException('Select at least one tag');
    }

    const { updated, audits } = await this.dataSource.transaction(async (em) => {
      const cases = await em.find(TestCase, {
        where: { id: In(testCaseIds), projectId },
        relations: ['tags'],
      });
      if (cases.length !== testCaseIds.length) {
        throw new BadRequestException('One or more test cases are not in this project');
      }

      const chosen = tagIds.length
        ? await em.find(Tag, { where: { id: In(tagIds), projectId } })
        : [];
      if (chosen.length !== tagIds.length) {
        throw new BadRequestException('One or more tags are not in this project');
      }

      const audits: {
        id: number;
        before: Record<string, any>;
        after: Record<string, any>;
        changes: Record<string, { old: any; new: any }>;
      }[] = [];
      let updated = 0;

      for (const tc of cases) {
        const current = tc.tags ?? [];
        const next = nextTagSet(dto.mode, current, chosen);
        if (sameTagIds(current, next)) continue;

        const before = snapshotTestCase(tc);
        tc.tags = next;
        await em.save(TestCase, tc);
        updated += 1;

        const after = snapshotTestCase(tc);
        const changes = computeDiff(before, after);
        if (Object.keys(changes).length > 0) {
          audits.push({ id: tc.id, before, after, changes });
        }
      }

      return { updated, audits };
    });

    if (updated > 0) {
      await this.invalidateProjectCaches(projectId);
      for (const entry of audits) {
        this.auditLog?.log('TestCase', entry.id, projectId, 'updated', actor, {
          before: entry.before,
          after: entry.after,
          changes: entry.changes,
        });
      }
    }

    return { updated };
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private checkAndWarnDuplicate(
    testCaseId: number,
    content: string,
    projectId: number,
  ): void {
    if (!this.semanticSearchService) return;
    const parsed = parseGherkin(content ?? '');
    const fingerprint = generateFingerprint(parsed.whenSteps, parsed.thenSteps);
    if (!fingerprint) return;
    this.semanticSearchService
      .checkDuplicate(fingerprint, projectId, testCaseId)
      .then((dupes) => {
        if (dupes.length > 0) {
          const refs = dupes.map((d) => `${d.refId} "${d.title}"`).join(', ');
          this.logger.warn(
            `TC-${testCaseId} fingerprint matches existing test case(s): ${refs}`,
          );
        }
      })
      .catch(() => undefined);
  }

  private readonly logger = new Logger(TestCasesService.name);
}
