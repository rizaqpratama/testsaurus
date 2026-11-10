import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { IdentityAuditFacade } from '../src/identity/public/identity-audit.facade';
import { IdentityFacade } from '../src/identity/public/identity.facade';
import { IdentityPrincipal as User } from '../src/identity/public/identity.types';
import { Folder } from '../src/test-management/domain/folder.entity';
import { Project } from '../src/test-management/domain/project.entity';
import { Tag } from '../src/test-management/domain/tag.entity';
import { invalidateTestCaseCaches } from '../src/test-management/domain/test-case-cache';
import { TestCaseCreation } from '../src/test-management/domain/test-case-creation';
import { TestCaseMetadata } from '../src/test-management/domain/test-case-metadata.entity';
import { TestCaseSearch } from '../src/test-management/domain/test-case-search';
import { FUZZY_THRESHOLD } from '../src/test-management/domain/test-case-search.sql';
import { TestCase } from '../src/test-management/domain/test-case.entity';
import { AddTestCaseTagUseCase } from '../src/test-management/features/add-test-case-tag/add-test-case-tag.use-case';
import { ApplyBulkTestCaseTagsUseCase } from '../src/test-management/features/apply-bulk-test-case-tags/apply-bulk-test-case-tags.use-case';
import { CreateEmbeddedScenarioUseCase } from '../src/test-management/features/create-embedded-scenario/create-embedded-scenario.use-case';
import { CreateRootTestCaseUseCase } from '../src/test-management/features/create-root-test-case/create-root-test-case.use-case';
import { CreateTestCaseUseCase } from '../src/test-management/features/create-test-case/create-test-case.use-case';
import { DeleteTestCaseMetadataKeyUseCase } from '../src/test-management/features/delete-test-case-metadata-key/delete-test-case-metadata-key.use-case';
import { TestCaseTrasher } from '../src/test-management/domain/trash/test-case-trasher';
import { DeleteTestCaseUseCase } from '../src/test-management/features/delete-test-case/delete-test-case.use-case';
import { DuplicateTestCaseUseCase } from '../src/test-management/features/duplicate-test-case/duplicate-test-case.use-case';
import { FindTestCaseTitleConflictsUseCase } from '../src/test-management/features/find-test-case-title-conflicts/find-test-case-title-conflicts.use-case';
import { GetTestCaseUseCase } from '../src/test-management/features/get-test-case/get-test-case.use-case';
import { ListProjectMetadataKeysUseCase } from '../src/test-management/features/list-project-metadata-keys/list-project-metadata-keys.use-case';
import { ListProjectStepsUseCase } from '../src/test-management/features/list-project-steps/list-project-steps.use-case';
import { RemoveTestCaseTagUseCase } from '../src/test-management/features/remove-test-case-tag/remove-test-case-tag.use-case';
import { ReorderFolderTestCasesUseCase } from '../src/test-management/features/reorder-folder-test-cases/reorder-folder-test-cases.use-case';
import { ScanTestCaseGherkinIssuesUseCase } from '../src/test-management/features/scan-test-case-gherkin-issues/scan-test-case-gherkin-issues.use-case';
import { SyncTestCaseReferencesUseCase } from '../src/test-management/features/sync-test-case-references/sync-test-case-references.use-case';
import { UpdateTestCaseUseCase } from '../src/test-management/features/update-test-case/update-test-case.use-case';
import { UpsertTestCaseMetadataUseCase } from '../src/test-management/features/upsert-test-case-metadata/upsert-test-case-metadata.use-case';
import { CatalogEnrichmentRegistry } from '../src/test-management/public/catalog-enrichment.registry';

const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

const mockTc = (overrides: Partial<TestCase> = {}): TestCase =>
  ({ id: 1, title: 'Test Case', content: 'Given I am a user', refId: 'TC-1', status: 'draft', priority: 'medium', isEmbedded: false, folderId: 1, projectId: 10, tags: [], metadata: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE, ...overrides } as TestCase);

/** One row of the phase-1 ranking query. */
const rankedRow = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  m_title: false,
  m_content: false,
  m_ref: false,
  m_folder: false,
  matched_tags: [],
  score: 0,
  ...overrides,
});

/** The SQL of the last ranking query (index 1 is the page query, 0 the count). */
const sqlOf = (ds: { query: { mock: { calls: unknown[][] } } }): string =>
  ds.query.mock.calls.map((c) => String(c[0])).join('\n');

const paramsOf = (ds: { query: { mock: { calls: unknown[][] } } }): unknown[] =>
  ds.query.mock.calls.flatMap((c) => (c[1] as unknown[]) ?? []);

const mockUser = (isSuperAdmin = false): User =>
  ({ id: 5, email: 't@t.com', name: 'T', auth0Sub: 'auth0|1', isSuperAdmin, picture: null, jiraToken: null, confluenceToken: null, confluenceBaseUrl: null, confluenceEmail: null, createdAt: new Date(), updatedAt: new Date(), projectMembers: [] } as User);

const sharedQueryBuilder = {
  leftJoinAndSelect: vi.fn().mockReturnThis(),
  leftJoin: vi.fn().mockReturnThis(),
  andWhere: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  orderBy: vi.fn().mockReturnThis(),
  skip: vi.fn().mockReturnThis(),
  take: vi.fn().mockReturnThis(),
  getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
};

const makeRepo = () => ({
  find: vi.fn(),
  findOne: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  delete: vi.fn().mockResolvedValue({ affected: 1 }),
  create: vi.fn((d) => d),
  findByIds: vi.fn(),
  createQueryBuilder: vi.fn(() => ({ ...sharedQueryBuilder })),
});

describe('Catalog test-case slices', () => {
  let service: any;
  let searchReader: TestCaseSearch;
  let identity: { getUserProjectIds: ReturnType<typeof vi.fn> };
  let repo: ReturnType<typeof makeRepo>;
  let metaRepo: ReturnType<typeof makeRepo>;
  let tagRepo: ReturnType<typeof makeRepo>;
  let folderRepo: ReturnType<typeof makeRepo>;
  let dataSource: { transaction: vi.Mock; getRepository: vi.Mock; query: vi.Mock };
  let cache: { get: vi.Mock; set: vi.Mock; del: vi.Mock };
  let embeddingService: { scheduleEmbed: vi.Mock; isEnabled: vi.Mock };
  let semanticSearchService: { isEnabled: vi.Mock };
  let trasher: { trash: ReturnType<typeof vi.fn> };
  let auditLog: { log: vi.Mock };
  let entityManager: { create: vi.Mock; save: vi.Mock; findOne: vi.Mock; find: vi.Mock; update: vi.Mock; query: vi.Mock };

  beforeEach(async () => {
    identity = { getUserProjectIds: vi.fn().mockResolvedValue([]) };
    repo = makeRepo();
    metaRepo = makeRepo();
    tagRepo = makeRepo();
    folderRepo = makeRepo();
    cache = { get: vi.fn(), set: vi.fn().mockResolvedValue(undefined), del: vi.fn().mockResolvedValue(undefined) };
    entityManager = {
      create: vi.fn((_entity, data) => data),
      save: vi.fn(async (entityOrTarget: any, maybeEntity?: any) => {
        const payload = maybeEntity ?? entityOrTarget;
        if (Array.isArray(payload)) return payload;
        if (payload?.tcPrefix) return payload;
        return { ...payload, id: payload?.id ?? 1 };
      }),
      findOne: vi.fn(),
      find: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
      // nextSequence (MAX+1) and the reorder UPDATE both run raw SQL in-transaction.
      query: vi.fn(async (sql: string) => (/MAX\("sequence"\)/.test(sql) ? [{ max: null }] : [])),
    };
    dataSource = {
      transaction: vi.fn(async (cb) => cb(entityManager)),
      getRepository: vi.fn().mockReturnValue({ find: vi.fn().mockResolvedValue([]) }),
      // search() runs raw SQL: the count query first, then the ranking page.
      query: vi.fn(async (sql: string) => (/COUNT\(\*\)/.test(sql) ? [{ total: 0 }] : [])),
    };
    embeddingService = { scheduleEmbed: vi.fn(), isEnabled: vi.fn().mockReturnValue(false) };
    semanticSearchService = { isEnabled: vi.fn().mockReturnValue(false) };
    auditLog = { log: vi.fn() };
    trasher = { trash: vi.fn().mockResolvedValue({ trashBatchId: 'b', count: 1 }) };

    const enrichment = new CatalogEnrichmentRegistry();
    enrichment.register({ scheduleEmbed: (id) => embeddingService.scheduleEmbed(id), warnDuplicate: vi.fn() });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        { provide: CatalogEnrichmentRegistry, useValue: enrichment },
        TestCaseCreation, GetTestCaseUseCase, CreateTestCaseUseCase, CreateEmbeddedScenarioUseCase, CreateRootTestCaseUseCase, DuplicateTestCaseUseCase, UpdateTestCaseUseCase, DeleteTestCaseUseCase, TestCaseSearch, ScanTestCaseGherkinIssuesUseCase, UpsertTestCaseMetadataUseCase, DeleteTestCaseMetadataKeyUseCase, AddTestCaseTagUseCase, RemoveTestCaseTagUseCase, ReorderFolderTestCasesUseCase, SyncTestCaseReferencesUseCase, ApplyBulkTestCaseTagsUseCase, FindTestCaseTitleConflictsUseCase, ListProjectMetadataKeysUseCase, ListProjectStepsUseCase,
        { provide: IdentityFacade, useValue: identity },
        { provide: getRepositoryToken(TestCase), useValue: repo },
        { provide: getRepositoryToken(TestCaseMetadata), useValue: metaRepo },
        { provide: getRepositoryToken(Tag), useValue: tagRepo },
        { provide: getRepositoryToken(Folder), useValue: folderRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: CACHE_MANAGER, useValue: cache },
        { provide: 'EmbeddingService', useValue: embeddingService },
        { provide: 'SemanticSearchService', useValue: semanticSearchService },
        { provide: IdentityAuditFacade, useValue: auditLog },
        { provide: TestCaseTrasher, useValue: trasher },
      ],
    }).compile();

    searchReader = module.get(TestCaseSearch);
    service = {
      search: (query: any, currentUser: any) => searchReader.search(query, currentUser),
      findByProject: (projectId: number, query: any) => searchReader.search({ ...query, projectId }, null),
      findByFolder: (folderId: number, query: any) => searchReader.search({ ...query, folderId }, null),
      scanGherkinIssues: (projectId: number, query: any) => module.get(ScanTestCaseGherkinIssuesUseCase).execute({ projectId, query }),
      invalidateProjectCaches: (projectId: number) => invalidateTestCaseCaches(cache as any, projectId),
    };
    service.findOne = (id: any) => module.get(GetTestCaseUseCase).execute({ id });
    service.create = (folderId: any, dto: any, actor: any) => module.get(CreateTestCaseUseCase).execute({ folderId, dto, actor });
    service.createEmbedded = (projectId: any, dto: any, actor: any) => module.get(CreateEmbeddedScenarioUseCase).execute({ projectId, dto, actor });
    service.createInProjectRoot = (projectId: any, dto: any, actor: any) => module.get(CreateRootTestCaseUseCase).execute({ projectId, dto, actor });
    service.duplicate = (id: any, dto: any, actor: any) => module.get(DuplicateTestCaseUseCase).execute({ id, dto, actor });
    service.update = (id: any, dto: any, actor: any, auditExtras: any) => module.get(UpdateTestCaseUseCase).execute({ id, dto, actor, auditExtras });
    service.remove = (id: any, actor: any, confirm?: string) => module.get(DeleteTestCaseUseCase).execute({ id, actor, confirm });
    service.upsertMetadata = (id: any, items: any, actor: any) => module.get(UpsertTestCaseMetadataUseCase).execute({ id, items, actor });
    service.deleteMetadataKey = (id: any, key: any, actor: any) => module.get(DeleteTestCaseMetadataKeyUseCase).execute({ id, key, actor });
    service.addTag = (testCaseId: any, tagId: any, actor: any) => module.get(AddTestCaseTagUseCase).execute({ testCaseId, tagId, actor });
    service.removeTag = (testCaseId: any, tagId: any, actor: any) => module.get(RemoveTestCaseTagUseCase).execute({ testCaseId, tagId, actor });
    service.reorderFolderTestCases = (folderId: any, orderedIds: any, actor: any) => module.get(ReorderFolderTestCasesUseCase).execute({ folderId, orderedIds, actor });
    service.syncRefIds = (projectId: any, actor: any) => module.get(SyncTestCaseReferencesUseCase).execute({ projectId, actor });
    service.applyBulkTags = (projectId: any, dto: any, actor: any) => module.get(ApplyBulkTestCaseTagsUseCase).execute({ projectId, dto, actor });
    service.findTitleConflicts = (projectId: any, title: any, excludeId: any) => module.get(FindTestCaseTitleConflictsUseCase).execute({ projectId, title, excludeId });
    service.getProjectMetadataKeys = (projectId: any) => module.get(ListProjectMetadataKeysUseCase).execute({ projectId });
    service.getProjectSteps = (projectId: any) => module.get(ListProjectStepsUseCase).execute({ projectId });
  });

  it('schedules enrichment only after creation commits and derived caches are cleared', async () => {
    const events: string[] = [];
    repo.findOne.mockResolvedValue(mockTc());
    entityManager.findOne.mockResolvedValue(null);
    dataSource.transaction.mockImplementation(async (work: any) => {
      const saved = await work(entityManager);
      events.push('commit');
      return saved;
    });
    cache.set.mockImplementation(async () => { events.push('cache'); });
    cache.del.mockImplementation(async () => { events.push('cache'); });
    embeddingService.scheduleEmbed.mockImplementation(() => { events.push('embed'); });
    auditLog.log.mockImplementation(() => { events.push('audit'); });
    await service.createInProjectRoot(10, { title: 'Ordered effects', content: 'Scenario: ordered\n  Given a case' });
    expect(embeddingService.scheduleEmbed).toHaveBeenCalledWith(1);
    expect(events[0]).toBe('commit');
    expect(events.slice(-2)).toEqual(['embed', 'audit']);
    expect(events.indexOf('embed')).toBeGreaterThan(events.lastIndexOf('cache'));
  });

  it('does not publish enrichment, caches or audit when creation rolls back', async () => {
    dataSource.transaction.mockRejectedValueOnce(new Error('catalog write failed'));
    await expect(service.createInProjectRoot(10, { title: 'Rollback case', content: 'Scenario: rollback\n  Given a case' })).rejects.toThrow('catalog write failed');
    expect(embeddingService.scheduleEmbed).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
    expect(cache.del).not.toHaveBeenCalled();
    expect(auditLog.log).not.toHaveBeenCalled();
  });

  describe('findOne()', () => {
    it('returns test case when found', async () => {
      repo.findOne.mockResolvedValue(mockTc());

      const result = await service.findOne(1);

      expect(result).toEqual(mockTc());
    });

    it('throws NotFoundException when not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('findTitleConflicts()', () => {
    // `any` because this builder exposes a different subset of the QueryBuilder
    // surface than the shared search-oriented mock above.
    const makeQb = (rows: Partial<TestCase>[] = []): any => ({
      select: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      getMany: vi.fn().mockResolvedValue(rows),
    });

    /** Every andWhere clause, joined, so assertions don't depend on call order. */
    const clausesOf = (qb: any) =>
      qb.andWhere.mock.calls.map((c: unknown[]) => String(c[0])).join(' | ');

    const bindingsOf = (qb: any) =>
      Object.assign({}, ...qb.andWhere.mock.calls.map((c: unknown[]) => c[1] ?? {}));

    it('matches ignoring case and surrounding whitespace', async () => {
      const qb = makeQb([{ id: 7, refId: 'PAY-42', title: 'Login works' } as TestCase]);
      repo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.findTitleConflicts(10, '  LOGIN Works  ');

      expect(result).toEqual([{ id: 7, refId: 'PAY-42', title: 'Login works' }]);
      expect(clausesOf(qb)).toContain('LOWER(BTRIM(tc."title")) = LOWER(BTRIM(:title))');
      // Trimmed before binding, so trailing spaces can't defeat the comparison.
      expect(bindingsOf(qb).title).toBe('LOGIN Works');
    });

    it('scopes the lookup to one project', async () => {
      const qb = makeQb();
      repo.createQueryBuilder.mockReturnValue(qb);

      await service.findTitleConflicts(10, 'Login works');

      expect(qb.where).toHaveBeenCalledWith('tc."projectId" = :projectId', { projectId: 10 });
    });

    it('excludes the test case being renamed', async () => {
      const qb = makeQb();
      repo.createQueryBuilder.mockReturnValue(qb);

      await service.findTitleConflicts(10, 'Login works', 7);

      expect(clausesOf(qb)).toContain('tc."id" != :excludeId');
      expect(bindingsOf(qb).excludeId).toBe(7);
    });

    it('does not add an exclusion when creating', async () => {
      const qb = makeQb();
      repo.createQueryBuilder.mockReturnValue(qb);

      await service.findTitleConflicts(10, 'Login works');

      expect(clausesOf(qb)).not.toContain('excludeId');
    });

    it('excludes embedded scenarios', async () => {
      const qb = makeQb();
      repo.createQueryBuilder.mockReturnValue(qb);

      await service.findTitleConflicts(10, 'Login works');

      expect(clausesOf(qb)).toContain('tc."isEmbedded" = false');
    });

    it('short-circuits a blank title without querying', async () => {
      repo.createQueryBuilder.mockClear();

      await expect(service.findTitleConflicts(10, '   ')).resolves.toEqual([]);
      expect(repo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('reports a null refId rather than dropping the conflict', async () => {
      const qb = makeQb([{ id: 7, refId: null, title: 'Login works' } as unknown as TestCase]);
      repo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.findTitleConflicts(10, 'Login works');

      expect(result).toEqual([{ id: 7, refId: null, title: 'Login works' }]);
    });

    it('never consults or writes the list cache', async () => {
      const qb = makeQb();
      repo.createQueryBuilder.mockReturnValue(qb);
      cache.get.mockClear();
      cache.set.mockClear();

      await service.findTitleConflicts(10, 'Login works');

      expect(cache.get).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
    });
  });

  describe('search() — project-scoped', () => {
    it('returns cached results on cache hit', async () => {
      const cached = { data: [mockTc()], meta: { page: 1, limit: 20, total: 1, pages: 1 } } as any;
      cache.get.mockImplementation((key: string) => {
        if (key.startsWith('tc:gen:')) return Promise.resolve(0);
        return Promise.resolve(cached);
      });

      const result = await service.search({ projectId: 10 }, null);

      expect(result).toEqual(cached);
      expect(repo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('queries DB and caches on cache miss', async () => {
      // Return null for all cache keys so the service falls through to DB
      cache.get.mockResolvedValue(null);
      dataSource.query.mockImplementation(async (sql: string) =>
        /COUNT\(\*\)/.test(sql) ? [{ total: 1 }] : [rankedRow()],
      );
      repo.find.mockResolvedValue([mockTc()]);

      const result = await service.search({ projectId: 10 }, null) as any;

      expect(result.data).toHaveLength(1);
      expect(cache.set).toHaveBeenCalled();
    });

    it('applies folderId filter', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, folderId: 5 }, null);

      expect(sqlOf(dataSource)).toContain('tc."folderId" =');
    });

    it.each([
      ['status', 'tc."status" = ANY('],
      ['priority', 'tc."priority" = ANY('],
      ['automationTestCoverage', 'tc."automationTestCoverage" = ANY('],
    ] as const)('filters %s against every selected value', async (field, fragment) => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, [field]: ['a', 'b'] } as any, null);

      expect(sqlOf(dataSource)).toContain(fragment);
      expect(paramsOf(dataSource)).toContainEqual(['a', 'b']);
    });

    it('omits an empty filter group rather than matching nothing', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, status: [], priority: [] }, null);

      const sql = sqlOf(dataSource);
      expect(sql).not.toContain('tc."status" =');
      expect(sql).not.toContain('tc."priority" =');
    });

    it('caches the same filter values under one key regardless of order', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, status: ['active', 'draft'] }, null);
      const first = cache.set.mock.calls[cache.set.mock.calls.length - 1][0];

      await service.search({ projectId: 10, status: ['draft', 'active'] }, null);
      const second = cache.set.mock.calls[cache.set.mock.calls.length - 1][0];

      expect(first).toBe(second);
    });

    it('caches different filter values under different keys', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, status: ['active'] }, null);
      const active = cache.set.mock.calls[cache.set.mock.calls.length - 1][0];

      // Sharing a key here would serve one filter's page for another's request.
      await service.search({ projectId: 10, status: ['draft'] }, null);
      const draft = cache.set.mock.calls[cache.set.mock.calls.length - 1][0];

      await service.search({ projectId: 10, automationTestCoverage: ['auto'] }, null);
      const coverage = cache.set.mock.calls[cache.set.mock.calls.length - 1][0];

      expect(new Set([active, draft, coverage]).size).toBe(3);
    });

    it('caches each sort order under its own key', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, sortBy: 'title' } as any, null);
      const byTitle = cache.set.mock.calls[cache.set.mock.calls.length - 1][0];

      // Sharing a key would serve a title-sorted page for a priority-sorted request.
      await service.search({ projectId: 10, sortBy: 'priority' } as any, null);
      const byPriority = cache.set.mock.calls[cache.set.mock.calls.length - 1][0];

      await service.search({ projectId: 10, sortBy: 'priority', sortDir: 'desc' } as any, null);
      const byPriorityDesc = cache.set.mock.calls[cache.set.mock.calls.length - 1][0];

      expect(new Set([byTitle, byPriority, byPriorityDesc]).size).toBe(3);
    });

    it('applies exact tcRef filter', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, tcRef: 'MM-47' }, null);

      expect(sqlOf(dataSource)).toContain('tc."refId" =');
      expect(paramsOf(dataSource)).toContain('MM-47');
    });

    it('includes tcRef in project cache key', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, tcRef: 'MM-47' }, null);

      const cacheGetCalls = cache.get.mock.calls.map((call) => String(call[0]));
      expect(cacheGetCalls.some((key) => key.includes(':rMM-47:'))).toBe(true);
    });

    it('matches case-insensitively with ILIKE, not LIKE', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, q: 'Login' }, null);

      const sql = sqlOf(dataSource);
      expect(sql).toContain('ILIKE');
      expect(sql).not.toMatch(/[^I]LIKE/);
      expect(paramsOf(dataSource)).toContain('%Login%');
    });

    it('matches tag names from the free-text query', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, q: 'smoke' }, null);

      const sql = sqlOf(dataSource);
      expect(sql).toContain('"test_case_tags"');
      expect(sql).toContain('t."name" ILIKE');
    });

    it('adds a fuzzy word_similarity clause so typos still match', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, q: 'lgoin' }, null);

      const sql = sqlOf(dataSource);
      expect(sql).toContain('word_similarity');
      expect(paramsOf(dataSource)).toContain(FUZZY_THRESHOLD);
    });

    it('filters tags case-insensitively via EXISTS, not a selected join', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, tags: ['SMOKE'] }, null);

      const sql = sqlOf(dataSource);
      expect(sql).toContain('LOWER(ft."name") = ANY');
      // Lower-cased before binding, so 'SMOKE' matches a tag stored as 'smoke'
      expect(paramsOf(dataSource)).toContainEqual(['smoke']);
    });

    it('quotes testCaseId in the metadata subquery', async () => {
      // Regression: the unquoted identifier folded to `testcaseid` and every
      // metadata-filtered search failed with "column does not exist".
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, metadata: [{ key: 'env', value: 'prod' }] }, null);

      const sql = sqlOf(dataSource);
      expect(sql).toContain('fm."testCaseId"');
      expect(sql).not.toMatch(/fm\.testCaseId[^"]/);
    });

    it('returns every tag on a hit, not just the filtered one', async () => {
      // Regression: filtering on the same alias that hydrated tc.tags used to
      // truncate the collection to the matched tag.
      cache.get.mockResolvedValue(null);
      const allTags = [{ id: 1, name: 'smoke' }, { id: 2, name: 'regression' }, { id: 3, name: 'p1' }];
      dataSource.query.mockImplementation(async (sql: string) =>
        /COUNT\(\*\)/.test(sql) ? [{ total: 1 }] : [rankedRow({ matched_tags: ['smoke'] })],
      );
      repo.find.mockResolvedValue([mockTc({ tags: allTags as any })]);

      const result = await service.search({ projectId: 10, q: 'smoke', tags: ['smoke'] }, null) as any;

      expect(result.data[0].tags).toHaveLength(3);
      expect(result.data[0].match.tags).toEqual(['smoke']);
      expect(result.data[0].match.fields).toContain('tag');
    });

    it('reports which fields matched and includes a content snippet', async () => {
      cache.get.mockResolvedValue(null);
      dataSource.query.mockImplementation(async (sql: string) =>
        /COUNT\(\*\)/.test(sql)
          ? [{ total: 1 }]
          : [rankedRow({ m_title: true, m_content: true, score: 1 })],
      );
      repo.find.mockResolvedValue([
        mockTc({ content: 'Given the user opens the login page and waits' }),
      ]);

      const result = await service.search({ projectId: 10, q: 'login' }, null) as any;

      expect(result.data[0].match.fields).toEqual(['title', 'content']);
      expect(result.data[0].match.snippet).toContain('login');
      expect(result.data[0].match.score).toBe(1);
    });

    it('searches on filters alone when no query is given', async () => {
      cache.get.mockResolvedValue(null);

      await service.search({ projectId: 10, tags: ['smoke'] }, null);

      const sql = sqlOf(dataSource);
      expect(sql).toContain('LOWER(ft."name") = ANY');
      // No query means no match clause and no fuzzy scoring
      expect(sql).not.toContain('word_similarity');
    });

    it('attaches no match explanation to a filter-only search', async () => {
      // An empty `fields` list is how the UI recognises a fuzzy hit, so a
      // query-less search must omit `match` rather than report zero fields.
      cache.get.mockResolvedValue(null);
      dataSource.query.mockImplementation(async (sql: string) =>
        /COUNT\(\*\)/.test(sql) ? [{ total: 1 }] : [rankedRow()],
      );
      repo.find.mockResolvedValue([mockTc()]);

      const result = await service.search({ projectId: 10, tags: ['smoke'] }, null) as any;

      expect(result.data[0].match).toBeUndefined();
    });

    it('preserves the relevance order returned by the ranking query', async () => {
      cache.get.mockResolvedValue(null);
      dataSource.query.mockImplementation(async (sql: string) =>
        /COUNT\(\*\)/.test(sql)
          ? [{ total: 3 }]
          : [rankedRow({ id: 3 }), rankedRow({ id: 1 }), rankedRow({ id: 2 })],
      );
      // repo.find returns rows in arbitrary (id) order
      repo.find.mockResolvedValue([mockTc({ id: 1 }), mockTc({ id: 2 }), mockTc({ id: 3 })]);

      const result = await service.search({ projectId: 10, q: 'x' }, null) as any;

      expect(result.data.map((d: any) => d.id)).toEqual([3, 1, 2]);
    });
  });

  describe('search() — global search', () => {
    it('returns empty for non-super-admin with no project memberships', async () => {
      identity.getUserProjectIds.mockResolvedValue([]);

      const result = await service.search({}, mockUser(false)) as any;

      expect(result.data).toEqual([]);
    });

    it('allows super-admin to search globally', async () => {
      cache.get.mockResolvedValue(null);
      dataSource.query.mockImplementation(async (sql: string) =>
        /COUNT\(\*\)/.test(sql) ? [{ total: 1 }] : [rankedRow()],
      );
      repo.find.mockResolvedValue([mockTc()]);

      const result = await service.search({ q: 'test' }, mockUser(true)) as any;

      expect(result.data).toHaveLength(1);
      // No membership predicate for a super admin
      expect(sqlOf(dataSource)).not.toContain('= ANY($');
    });

    it('scopes a non-super-admin to their member projects', async () => {
      cache.get.mockResolvedValue(null);
      identity.getUserProjectIds.mockResolvedValue([4, 9]);

      await service.search({ q: 'test' }, mockUser(false));

      expect(sqlOf(dataSource)).toContain('tc."projectId" = ANY(');
      expect(paramsOf(dataSource)).toContainEqual([4, 9]);
    });
  });

  describe('getProjectMetadataKeys()', () => {
    it('groups values under their key', async () => {
      cache.get.mockResolvedValue(null);
      dataSource.query.mockResolvedValue([
        { key: 'env', value: 'prod' },
        { key: 'env', value: 'staging' },
        { key: 'jira', value: 'NV-1' },
      ]);

      const result = await service.getProjectMetadataKeys(10);

      expect(result).toEqual([
        { key: 'env', values: ['prod', 'staging'] },
        { key: 'jira', values: ['NV-1'] },
      ]);
    });

    it('quotes testCaseId and scopes to the project', async () => {
      cache.get.mockResolvedValue(null);
      dataSource.query.mockResolvedValue([]);

      await service.getProjectMetadataKeys(10);

      const [sql, params] = dataSource.query.mock.calls[0];
      expect(String(sql)).toContain('m."testCaseId"');
      expect(String(sql)).toContain('tc."projectId" = $1');
      expect(params).toEqual([10]);
    });

    it('caps the values suggested for one key', async () => {
      cache.get.mockResolvedValue(null);
      dataSource.query.mockResolvedValue(
        Array.from({ length: 150 }, (_, i) => ({ key: 'id', value: `v${i}` })),
      );

      const result = await service.getProjectMetadataKeys(10);

      expect(result[0].values).toHaveLength(100);
    });

    it('serves from cache without querying', async () => {
      const cached = [{ key: 'env', values: ['prod'] }];
      cache.get.mockResolvedValue(cached);

      const result = await service.getProjectMetadataKeys(10);

      expect(result).toBe(cached);
      expect(dataSource.query).not.toHaveBeenCalled();
    });
  });

  describe('metadata suggestion cache invalidation', () => {
    // The two metadata-only paths cleared nothing before, so edits left the
    // derived caches stale.
    it('clears on upsertMetadata', async () => {
      repo.findOne.mockResolvedValue(mockTc());
      metaRepo.delete.mockResolvedValue({ affected: 1 });
      metaRepo.save.mockResolvedValue([]);

      await service.upsertMetadata(1, [{ key: 'env', value: 'prod' }]);

      expect(cache.del).toHaveBeenCalledWith('metadata-keys:10');
      expect(cache.del).toHaveBeenCalledWith('steps:10');
    });

    it('clears on deleteMetadataKey', async () => {
      repo.findOne.mockResolvedValue(mockTc());
      metaRepo.delete.mockResolvedValue({ affected: 1 });

      await service.deleteMetadataKey(1, 'env');

      expect(cache.del).toHaveBeenCalledWith('metadata-keys:10');
    });
  });

  describe('create()', () => {
    it('throws NotFoundException when folder not found', async () => {
      folderRepo.findOne.mockResolvedValue(null);

      await expect(service.create(999, { title: 'TC' } as any, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });

    it('validates folder exists before creating', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 1, projectId: 10 });
      entityManager.findOne.mockResolvedValue(null);
      repo.findOne.mockResolvedValue({ id: 1, title: 'New TC', content: '', refId: 'TC-1', status: 'draft', priority: 'medium', folderId: 1, projectId: 10, tags: [], metadata: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE });

      await service.create(1, { title: 'New TC', content: '' } as any, { id: null, sub: null });

      expect(folderRepo.findOne).toHaveBeenCalledWith({ where: { id: 1 } });
      expect(dataSource.transaction).toHaveBeenCalled();
    });

    it('rejects invalid Scenario Outline content on create', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 1, projectId: 10 });

      await expect(service.create(1, {
        title: 'Bad outline',
        content: [
          'Scenario Outline: Verify a check',
          '  Given I verify <check>',
          '  Examples:',
          '    | other |',
          '    | yes   |',
        ].join('\n'),
      } as any, { id: null, sub: null })).rejects.toThrow(BadRequestException);

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('persists the description', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 1, projectId: 10 });
      entityManager.findOne.mockResolvedValue(null);
      repo.findOne.mockResolvedValue(mockTc({ description: 'Happy-path login' }));

      await service.create(1, { title: 'New TC', description: 'Happy-path login' } as any, { id: null, sub: null });

      expect(entityManager.create).toHaveBeenCalledWith(TestCase, expect.objectContaining({
        description: 'Happy-path login',
      }));
    });
  });

  describe('scanGherkinIssues()', () => {
    it('returns invalid cases with reasons', async () => {
      vi.spyOn(searchReader, 'search').mockResolvedValue({
        data: [
          { id: 1, refId: 'TC-1', title: 'Good', content: 'Scenario: ok\n  Given x' },
          {
            id: 2,
            refId: 'TC-2',
            title: 'Bad',
            content: 'Scenario Outline: row\n  Given <check>\n  Examples:\n    | other |\n    | yes |',
          },
        ] as any,
        meta: { page: 1, limit: 100_000, total: 2, pages: 1 },
      });

      const result = await service.scanGherkinIssues(10);

      expect(result.data).toHaveLength(1);
      expect(result.data[0].testCaseId).toBe(2);
      expect(result.data[0].reason).toMatch(/placeholder <check>/);
      expect(result.meta.total).toBe(1);
    });

    it('filters and paginates issues', async () => {
      vi.spyOn(searchReader, 'search').mockResolvedValue({
        data: [
          { id: 1, refId: 'TC-1', title: 'Alpha', content: 'Scenario Outline: x\n  Given <a>\n  Examples:\n    | b |\n    | c |' },
          { id: 2, refId: 'TC-2', title: 'Beta', content: 'Scenario Outline: y\n  Given <x>\n  Examples:\n    | z |\n    | w |' },
        ] as any,
        meta: { page: 1, limit: 100_000, total: 2, pages: 1 },
      });

      const page1 = await service.scanGherkinIssues(10, { page: 1, limit: 1 } as any);
      expect(page1.data).toHaveLength(1);
      expect(page1.meta.total).toBe(2);
      expect(page1.meta.pages).toBe(2);

      const filtered = await service.scanGherkinIssues(10, { q: 'beta' } as any);
      expect(filtered.data).toHaveLength(1);
      expect(filtered.data[0].testCaseId).toBe(2);
    });

    it('loads a focused case by numeric id without SQL title match', async () => {
      vi.spyOn(searchReader, 'search').mockResolvedValue({ data: [], meta: { page: 1, limit: 100_000, total: 0, pages: 0 } });
      repo.findOne.mockResolvedValue({
        id: 9970,
        projectId: 10,
        isEmbedded: false,
        refId: 'PI-9970',
        title: 'Webhook case',
        content: 'Scenario Outline: x\n  Given <a>\n  Examples:\n    | b |\n    | c |',
      } as any);

      const focused = await service.scanGherkinIssues(10, { q: '9970' } as any);
      expect(focused.data).toHaveLength(1);
      expect(focused.data[0].testCaseId).toBe(9970);
    });
  });

  describe('update() metadata on invalid legacy content', () => {
    it('allows tag-only updates without re-validating unchanged Gherkin', async () => {
      const invalidContent = [
        'Scenario Outline: Verify a check',
        '  Given I verify <check>',
        '  Examples:',
        '    | other |',
        '    | yes   |',
      ].join('\n');
      repo.findOne
        .mockResolvedValueOnce(mockTc({ id: 5, content: invalidContent, tags: [] }))
        .mockResolvedValueOnce(mockTc({ id: 5, content: invalidContent, tags: [{ id: 9, name: 'smoke' }] as any }));
      tagRepo.findByIds.mockResolvedValue([{ id: 9, name: 'smoke' }]);
      repo.save.mockImplementation(async (tc) => tc);

      await service.update(5, { tagIds: [9] } as any, { id: null, sub: null });

      expect(repo.save).toHaveBeenCalled();
    });
  });

  describe('sequence assignment', () => {
    it('appends a created test case to the end of its folder', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 3, projectId: 10 });
      entityManager.findOne.mockResolvedValue(null);
      entityManager.query.mockResolvedValue([{ max: '4' }]);
      repo.findOne.mockResolvedValue(mockTc({ id: 9, folderId: 3 }));

      await service.create(3, { title: 'New TC' } as any, { id: null, sub: null });

      const lastSave = entityManager.save.mock.calls.filter(([t]) => t === TestCase).slice(-1)[0];
      expect(lastSave?.[1]).toMatchObject({ sequence: 5 });
      // Scoped to the folder, null-safely.
      expect(entityManager.query).toHaveBeenCalledWith(
        expect.stringContaining('IS NOT DISTINCT FROM'),
        [10, 3],
      );
    });

    it('starts at 1 in an empty folder', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 3, projectId: 10 });
      entityManager.findOne.mockResolvedValue(null);
      entityManager.query.mockResolvedValue([{ max: null }]);
      repo.findOne.mockResolvedValue(mockTc({ id: 9, folderId: 3 }));

      await service.create(3, { title: 'New TC' } as any, { id: null, sub: null });

      const lastSave = entityManager.save.mock.calls.filter(([t]) => t === TestCase).slice(-1)[0];
      expect(lastSave?.[1]).toMatchObject({ sequence: 1 });
    });

    it('appends to the target folder when a test case moves', async () => {
      const existing = mockTc({ id: 5, title: 'Login', folderId: 3, projectId: 10, sequence: 2 });
      repo.findOne.mockResolvedValueOnce(existing).mockResolvedValue(mockTc({ id: 5, folderId: 9 }));
      folderRepo.findOne.mockResolvedValue({ id: 9, projectId: 10 });
      dataSource.query.mockResolvedValue([{ max: '7' }]);

      await service.update(5, { folderId: 9 } as any, { id: null, sub: null });

      expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ folderId: 9, sequence: 8 }));
    });
  });

  describe('reorderFolderTestCases()', () => {
    beforeEach(() => {
      folderRepo.findOne.mockResolvedValue({ id: 3, projectId: 10 });
      entityManager.findOne.mockResolvedValue({ id: 10 }); // project lock
      entityManager.find.mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }]);
    });

    it('writes 1-based positions from the given order', async () => {
      const result = await service.reorderFolderTestCases(3, [2, 3, 1], { id: null, sub: null });

      expect(result).toEqual({ reordered: 3 });
      expect(entityManager.query).toHaveBeenCalledWith(
        expect.stringContaining('WITH ORDINALITY'),
        [[2, 3, 1]],
      );
      // Reordered lists must not stay cached for 5 minutes.
      expect(cache.set).toHaveBeenCalledWith('tc:gen:10', expect.any(Number), expect.any(Number));
      // One folder-level audit entry, not N per-case entries.
      expect(auditLog.log).toHaveBeenCalledTimes(1);
      expect(auditLog.log).toHaveBeenCalledWith('Folder', 3, 10, 'updated', expect.anything(), expect.anything());
    });

    it('rejects ids that are not in the folder', async () => {
      await expect(
        service.reorderFolderTestCases(3, [1, 2, 99], { id: null, sub: null }),
      ).rejects.toThrow(BadRequestException);
      expect(entityManager.query).not.toHaveBeenCalled();
    });

    it('rejects a partial list', async () => {
      await expect(
        service.reorderFolderTestCases(3, [1, 2], { id: null, sub: null }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects duplicate ids', async () => {
      await expect(
        service.reorderFolderTestCases(3, [1, 2, 2], { id: null, sub: null }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException for a missing folder', async () => {
      folderRepo.findOne.mockResolvedValue(null);
      await expect(
        service.reorderFolderTestCases(404, [1], { id: null, sub: null }),
      ).rejects.toThrow(NotFoundException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('title whitespace', () => {
    it('stores a trimmed title on create', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 1, projectId: 10 });
      entityManager.findOne.mockResolvedValue(null);
      repo.findOne.mockResolvedValue(mockTc({ title: 'Login works' }));

      await service.create(1, { title: '  Login works  ' } as any, { id: null, sub: null });

      expect(entityManager.create).toHaveBeenCalledWith(TestCase, expect.objectContaining({
        title: 'Login works',
      }));
    });

    it('rejects a title that is only whitespace, before touching the database', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 1, projectId: 10 });

      await expect(
        service.create(1, { title: '   ' } as any, { id: null, sub: null }),
      ).rejects.toThrow(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('stores a trimmed title on update', async () => {
      const existing = mockTc({ id: 5, title: 'Old title', projectId: 10 });
      repo.findOne.mockResolvedValueOnce(existing).mockResolvedValue(mockTc({ id: 5, title: 'Login works' }));

      await service.update(5, { title: '  Login works  ' } as any, { id: null, sub: null });

      expect(repo.save).toHaveBeenCalledWith(expect.objectContaining({ title: 'Login works' }));
    });

    it('treats a whitespace-only edit as no change and logs nothing', async () => {
      const existing = mockTc({ id: 5, title: 'Login works', projectId: 10 });
      repo.findOne.mockResolvedValueOnce(existing).mockResolvedValue(mockTc({ id: 5, title: 'Login works' }));

      await service.update(5, { title: '  Login works  ' } as any, { id: null, sub: null });

      expect(auditLog.log).not.toHaveBeenCalled();
    });

    it('rejects a whitespace-only title on update', async () => {
      repo.findOne.mockResolvedValue(mockTc({ id: 5, title: 'Login works' }));

      await expect(
        service.update(5, { title: '  ' } as any, { id: null, sub: null }),
      ).rejects.toThrow(BadRequestException);
      expect(repo.save).not.toHaveBeenCalled();
    });
  });

  describe('duplicate()', () => {
    const source = () =>
      mockTc({
        id: 7,
        title: 'Login flow',
        content: 'Given a user',
        description: 'Covers the login flow',
        status: 'active',
        priority: 'high',
        automationTestCoverage: 'auto',
        folderId: 3,
        projectId: 10,
        refId: 'TC-7',
        tags: [{ id: 21, name: 'smoke' } as any],
        metadata: [{ key: 'Jira', value: 'TS-1' } as any],
      });

    beforeEach(() => {
      entityManager.findOne.mockResolvedValue(null);
      tagRepo.findByIds.mockResolvedValue([{ id: 21, name: 'smoke' }]);
    });

    it('copies everything except identity into the same folder under the new title', async () => {
      repo.findOne
        .mockResolvedValueOnce(source())
        .mockResolvedValue(mockTc({ id: 99, title: 'Login flow (1)', folderId: 3 }));

      await service.duplicate(7, { title: 'Login flow (1)' }, { id: null, sub: null });

      expect(entityManager.create).toHaveBeenCalledWith(TestCase, expect.objectContaining({
        title: 'Login flow (1)',
        content: 'Given a user',
        description: 'Covers the login flow',
        status: 'active',
        priority: 'high',
        automationTestCoverage: 'auto',
        folderId: 3,
        projectId: 10,
        isEmbedded: false,
      }));
      expect(tagRepo.findByIds).toHaveBeenCalledWith([21]);
      const metaSave = entityManager.save.mock.calls.find(([target]) => target === TestCaseMetadata);
      expect(metaSave?.[1]).toEqual([expect.objectContaining({ key: 'Jira', value: 'TS-1' })]);
    });

    it('does not copy the source refId', async () => {
      repo.findOne
        .mockResolvedValueOnce(source())
        .mockResolvedValue(mockTc({ id: 99 }));

      await service.duplicate(7, { title: 'Copy' }, { id: null, sub: null });

      const createPayload = entityManager.create.mock.calls.find(([target]) => target === TestCase)?.[1];
      expect(createPayload.refId).toBeUndefined();
    });

    it('throws NotFoundException when the source is missing', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.duplicate(999, { title: 'Copy' }, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });

    it('rejects embedded scenarios', async () => {
      repo.findOne.mockResolvedValue(mockTc({ isEmbedded: true }));

      await expect(service.duplicate(1, { title: 'Copy' }, { id: null, sub: null })).rejects.toThrow(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('places the copy in the requested folder', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 9, projectId: 10 });
      repo.findOne
        .mockResolvedValueOnce(source())
        .mockResolvedValue(mockTc({ id: 99, title: 'Copy', folderId: 9 }));

      await service.duplicate(7, { title: 'Copy', folderId: 9 }, { id: null, sub: null });

      expect(entityManager.create).toHaveBeenCalledWith(TestCase, expect.objectContaining({
        folderId: 9,
        projectId: 10,
      }));
    });

    it('throws NotFoundException when the target folder is missing', async () => {
      folderRepo.findOne.mockResolvedValue(null);
      repo.findOne.mockResolvedValue(source());

      await expect(
        service.duplicate(7, { title: 'Copy', folderId: 404 }, { id: null, sub: null }),
      ).rejects.toThrow(NotFoundException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('refuses a target folder in another project', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 9, projectId: 77 });
      repo.findOne.mockResolvedValue(source());

      await expect(
        service.duplicate(7, { title: 'Copy', folderId: 9 }, { id: null, sub: null }),
      ).rejects.toThrow(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('createInProjectRoot()', () => {
    it('creates a normal non-embedded project test case with folderId null', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'TC', nextRefNumber: 0 });
      repo.findOne.mockResolvedValue({
        id: 1,
        title: 'Root TC',
        content: '',
        refId: 'TC-1',
        status: 'draft',
        priority: 'medium',
        isEmbedded: false,
        folderId: null,
        projectId: 10,
        tags: [],
        metadata: [],
        createdAt: FIXED_DATE,
        updatedAt: FIXED_DATE,
      });

      const result = await service.createInProjectRoot(10, { title: 'Root TC', content: '' } as any, { id: null, sub: null });

      expect(entityManager.create).toHaveBeenCalledWith(TestCase, expect.objectContaining({
        title: 'Root TC',
        folderId: null,
        projectId: 10,
        isEmbedded: false,
      }));
      expect(result.folderId).toBeNull();
      expect(result.projectId).toBe(10);
      expect(result.isEmbedded).toBe(false);
    });

    it('rolls back when metadata persistence fails', async () => {
      const error = new Error('duplicate key value violates unique constraint');
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'TC', nextRefNumber: 0 });
      entityManager.save.mockImplementation(async (entityOrTarget: any, maybeEntity?: any) => {
        const payload = maybeEntity ?? entityOrTarget;
        if (Array.isArray(payload)) {
          throw error;
        }
        if (payload?.tcPrefix) return payload;
        return { ...payload, id: payload?.id ?? 1 };
      });

      await expect(service.createInProjectRoot(10, {
        title: 'Root TC',
        content: '',
        metadata: [{ key: 'cucumberStudioId', value: 'scn-1' }],
      } as any, { id: null, sub: null })).rejects.toThrow(error);

      expect(repo.findOne).not.toHaveBeenCalled();
      expect(cache.del).not.toHaveBeenCalled();
      expect(auditLog.log).not.toHaveBeenCalled();
    });
  });

  describe('remove()', () => {
    it('throws NotFoundException when test case not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.remove(999, { id: null, sub: null })).rejects.toThrow(NotFoundException);
      expect(trasher.trash).not.toHaveBeenCalled();
    });

    it('moves the case to Trash with the typed confirmation instead of removing the row', async () => {
      repo.findOne.mockResolvedValue({ id: 7, projectId: 3, refId: 'TC-7' });

      await service.remove(7, { id: 1, sub: 's' }, 'TC-7');

      expect(trasher.trash).toHaveBeenCalledWith(3, [7], { id: 1, sub: 's' }, 'TC-7');
      expect(repo.remove).not.toHaveBeenCalled();
    });
  });

  describe('syncRefIds()', () => {
    it.each([false, true])('preserves target owners regardless of input order (reversed: %s)', async (reversed) => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'PI', nextRefNumber: 2000 });
      const cases = [{ id: 1660, refId: 'TC-1660' }, { id: 2000, refId: 'PI-1660' }, { id: 2001, refId: 'TC-2001' }];
      entityManager.find.mockResolvedValueOnce(reversed ? [...cases].reverse() : cases).mockResolvedValueOnce([]);
      const result = await service.syncRefIds(10);
      expect(result).toEqual({ projectId: 10, refIdPrefix: 'PI', total: 3, updated: 1, alreadySynced: 1,
        conflicts: [{ id: 1660, refId: 'TC-1660', target: 'PI-1660', reason: 'duplicate ref number within project' }] });
      expect(entityManager.update).toHaveBeenCalledTimes(2);
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 2001 }, { refId: 'PI-2001' });
      expect(entityManager.update).not.toHaveBeenCalledWith(TestCase, { id: 1660 }, expect.anything());
      expect(entityManager.update).not.toHaveBeenCalledWith(TestCase, { id: 2000 }, expect.anything());
    });

    it.each([false, true])('chooses duplicate claimants deterministically (reversed: %s)', async (reversed) => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'PI', nextRefNumber: 10 });
      const cases = [{ id: 1, refId: 'OLD-8' }, { id: 2, refId: 'TC-8' }];
      entityManager.find.mockResolvedValueOnce(reversed ? [...cases].reverse() : cases).mockResolvedValueOnce([]);
      const result = await service.syncRefIds(10);
      expect(result.updated).toBe(1);
      expect(result.conflicts).toEqual([{ id: 2, refId: 'TC-8', target: 'PI-8', reason: 'duplicate ref number within project' }]);
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 1 }, { refId: 'PI-8' });
    });

    it('throws NotFoundException when project not found', async () => {
      entityManager.findOne.mockResolvedValue(null);

      await expect(service.syncRefIds(999, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });

    it('rewrites refIds to the project prefix keeping the ref number', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'NEW', nextRefNumber: 10 });
      entityManager.find
        .mockResolvedValueOnce([
          { id: 1, refId: 'OLD-1' },
          { id: 2, refId: 'OLD-2' },
          { id: 3, refId: 'NEW-3' },
        ])
        .mockResolvedValueOnce([]); // no external conflicts

      const result = await service.syncRefIds(10, { id: 5, sub: 'auth0|1' });

      expect(result).toEqual({
        projectId: 10,
        refIdPrefix: 'NEW',
        total: 3,
        updated: 2,
        alreadySynced: 1,
        conflicts: [],
      });
      // Phase 1: clear, phase 2: assign
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: expect.anything() }, { refId: null });
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 1 }, { refId: 'NEW-1' });
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 2 }, { refId: 'NEW-2' });
      expect(auditLog.log).toHaveBeenCalledTimes(2);
      expect(auditLog.log).toHaveBeenCalledWith('TestCase', 1, 10, 'updated', { id: 5, sub: 'auth0|1' }, {
        changes: { refId: { old: 'OLD-1', new: 'NEW-1' } },
      });
    });

    it('falls back to the TC prefix when project has no tcPrefix', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: null, nextRefNumber: 0 });
      entityManager.find
        .mockResolvedValueOnce([{ id: 7, refId: 'OLD-7' }])
        .mockResolvedValueOnce([]);

      const result = await service.syncRefIds(10, { id: null, sub: null });

      expect(result.refIdPrefix).toBe('TC');
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 7 }, { refId: 'TC-7' });
    });

    it('uses the row id when refId is missing or has no numeric suffix', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'NEW', nextRefNumber: 0 });
      entityManager.find
        .mockResolvedValueOnce([
          { id: 4, refId: null },
          { id: 8, refId: 'weird' },
        ])
        .mockResolvedValueOnce([]);

      await service.syncRefIds(10, { id: null, sub: null });

      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 4 }, { refId: 'NEW-4' });
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 8 }, { refId: 'NEW-8' });
    });

    it('reports conflicts instead of creating duplicate refIds', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'NEW', nextRefNumber: 10 });
      entityManager.find
        .mockResolvedValueOnce([
          { id: 1, refId: 'NEW-3' },  // already synced, owns NEW-3
          { id: 2, refId: 'OLD-3' },  // would also become NEW-3 → in-project conflict
          { id: 3, refId: 'OLD-9' },  // NEW-9 taken by another project → external conflict
        ])
        .mockResolvedValueOnce([{ refId: 'NEW-9' }]);

      const result = await service.syncRefIds(10, { id: null, sub: null });

      expect(result.updated).toBe(0);
      expect(result.alreadySynced).toBe(1);
      expect(result.conflicts).toEqual([
        { id: 2, refId: 'OLD-3', target: 'NEW-3', reason: 'duplicate ref number within project' },
        { id: 3, refId: 'OLD-9', target: 'NEW-9', reason: 'ref id in use by another project' },
      ]);
      expect(entityManager.update).not.toHaveBeenCalled();
      expect(auditLog.log).not.toHaveBeenCalled();
    });

    it('advances nextRefNumber past the highest synced number', async () => {
      const project = { id: 10, tcPrefix: 'NEW', nextRefNumber: 2 };
      entityManager.findOne.mockResolvedValue(project);
      entityManager.find
        .mockResolvedValueOnce([{ id: 1, refId: 'OLD-42' }])
        .mockResolvedValueOnce([]);

      await service.syncRefIds(10, { id: null, sub: null });

      expect(project.nextRefNumber).toBe(42);
      expect(entityManager.save).toHaveBeenCalledWith(Project, project);
    });
  });

  describe('applyBulkTags()', () => {
    const actor = { id: 5, sub: 'auth0|1' };
    const tag = (id: number, name: string) =>
      ({ id, name, projectId: 10, color: '#94a3b8' }) as Tag;

    const stubLookups = (cases: TestCase[], tags: Tag[] = []) => {
      entityManager.find.mockImplementation(async (entity: unknown) => {
        if (entity === TestCase) return cases;
        if (entity === Tag) return tags;
        return [];
      });
    };

    it('replaces tags and audits only the cases whose names changed', async () => {
      const smoke = tag(1, 'smoke');
      const regression = tag(2, 'regression');
      const changed = mockTc({ id: 1, projectId: 10, tags: [smoke] });
      const already = mockTc({ id: 2, projectId: 10, tags: [regression] });
      stubLookups([changed, already], [regression]);

      const result = await service.applyBulkTags(10, {
        testCaseIds: [1, 2],
        mode: 'replace',
        tagIds: [2],
      }, actor);

      expect(result).toEqual({ updated: 1 });
      expect(changed.tags).toEqual([regression]);
      expect(entityManager.save).toHaveBeenCalledTimes(1);
      expect(auditLog.log).toHaveBeenCalledTimes(1);
      expect(auditLog.log).toHaveBeenCalledWith(
        'TestCase',
        1,
        10,
        'updated',
        actor,
        expect.objectContaining({
          changes: expect.objectContaining({
            tags: { old: ['smoke'], new: ['regression'] },
          }),
        }),
      );
      expect(cache.set).toHaveBeenCalledWith('tc:gen:10', expect.any(Number), 3_600_000);
    });

    it('appends tags the case does not already have', async () => {
      const smoke = tag(1, 'smoke');
      const regression = tag(2, 'regression');
      const tc = mockTc({ id: 1, projectId: 10, tags: [smoke] });
      stubLookups([tc], [smoke, regression]);

      const result = await service.applyBulkTags(10, {
        testCaseIds: [1],
        mode: 'append',
        tagIds: [1, 2],
      }, actor);

      expect(result).toEqual({ updated: 1 });
      expect(tc.tags.map((item) => item.name)).toEqual(['smoke', 'regression']);
    });

    it('removes only the chosen tags', async () => {
      const smoke = tag(1, 'smoke');
      const regression = tag(2, 'regression');
      const tc = mockTc({ id: 1, projectId: 10, tags: [smoke, regression] });
      stubLookups([tc], [smoke]);

      const result = await service.applyBulkTags(10, {
        testCaseIds: [1],
        mode: 'remove',
        tagIds: [1],
      }, actor);

      expect(result).toEqual({ updated: 1 });
      expect(tc.tags).toEqual([regression]);
      expect(auditLog.log).toHaveBeenCalledWith(
        'TestCase',
        1,
        10,
        'updated',
        actor,
        expect.objectContaining({
          changes: expect.objectContaining({
            tags: { old: ['smoke', 'regression'], new: ['regression'] },
          }),
        }),
      );
    });

    it('clears tags when replace is given none', async () => {
      const tc = mockTc({ id: 1, projectId: 10, tags: [tag(1, 'smoke')] });
      stubLookups([tc]);

      const result = await service.applyBulkTags(10, {
        testCaseIds: [1],
        mode: 'replace',
        tagIds: [],
      }, actor);

      expect(result).toEqual({ updated: 1 });
      expect(tc.tags).toEqual([]);
    });

    it('does not audit when append or remove changes nothing', async () => {
      const smoke = tag(1, 'smoke');
      const present = mockTc({ id: 1, projectId: 10, tags: [smoke] });
      stubLookups([present], [smoke]);

      const appended = await service.applyBulkTags(10, {
        testCaseIds: [1],
        mode: 'append',
        tagIds: [1],
      }, actor);

      const absent = mockTc({ id: 2, projectId: 10, tags: [smoke] });
      stubLookups([absent], [tag(2, 'regression')]);
      const removed = await service.applyBulkTags(10, {
        testCaseIds: [2],
        mode: 'remove',
        tagIds: [2],
      }, actor);

      expect(appended).toEqual({ updated: 0 });
      expect(removed).toEqual({ updated: 0 });
      expect(entityManager.save).not.toHaveBeenCalled();
      expect(auditLog.log).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
    });

    it('rejects a foreign test case before writing', async () => {
      stubLookups([mockTc({ id: 1, projectId: 10, tags: [] })]);

      await expect(service.applyBulkTags(10, {
        testCaseIds: [1, 99],
        mode: 'replace',
        tagIds: [],
      }, actor)).rejects.toThrow(BadRequestException);

      expect(entityManager.save).not.toHaveBeenCalled();
      expect(auditLog.log).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
    });

    it('rejects a foreign tag before writing', async () => {
      stubLookups([mockTc({ id: 1, projectId: 10, tags: [] })], []);

      await expect(service.applyBulkTags(10, {
        testCaseIds: [1],
        mode: 'append',
        tagIds: [5],
      }, actor)).rejects.toThrow('One or more tags are not in this project');

      expect(entityManager.save).not.toHaveBeenCalled();
      expect(auditLog.log).not.toHaveBeenCalled();
    });

    it('rejects an empty test case list before opening a transaction', async () => {
      await expect(service.applyBulkTags(10, {
        testCaseIds: [],
        mode: 'replace',
        tagIds: [],
      }, actor)).rejects.toThrow(BadRequestException);

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('treats duplicate ids as one case', async () => {
      const smoke = tag(1, 'smoke');
      const tc = mockTc({ id: 1, projectId: 10, tags: [] });
      stubLookups([tc], [smoke]);

      const result = await service.applyBulkTags(10, {
        testCaseIds: [1, 1],
        mode: 'replace',
        tagIds: [1, 1],
      }, actor);

      expect(result).toEqual({ updated: 1 });
    });

    it('does not audit or invalidate caches when the write fails', async () => {
      stubLookups([mockTc({ id: 1, projectId: 10, tags: [] })], [tag(1, 'smoke')]);
      entityManager.save.mockRejectedValueOnce(new Error('db down'));

      await expect(service.applyBulkTags(10, {
        testCaseIds: [1],
        mode: 'replace',
        tagIds: [1],
      }, actor)).rejects.toThrow('db down');

      expect(auditLog.log).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
    });
  });
});
