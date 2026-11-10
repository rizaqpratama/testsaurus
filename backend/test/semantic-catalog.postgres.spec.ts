import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DataSource } from 'typeorm';
import { legacyHybridQuery } from './fixtures/legacy-hybrid-catalog-query';

const url = process.env.MIGRATION_CATALOG_DATABASE_URL;
describe.skipIf(!url)('Semantic catalog owner integration (PostgreSQL)', () => {
  const load = (name: string) => createRequire(path.resolve('package.json'))(path.resolve('dist/src', name));
  let source: DataSource;
  let scopes: any;
  let catalog: any;
  let embedding: any;
  let semantic: any;
  let projectId: number;
  let otherProjectId: number;
  let folderId: number;
  let cases: number[];
  const vector = (index = 0) => Array.from({ length: 768 }, (_, i) => i === 0 ? 1 : i === 1 ? index / 10 : 0);
  const cache = { get: async () => undefined, del: async () => undefined, set: async () => undefined };
  beforeAll(async () => {
    const config = load('platform/database/database.config');
    source = new DataSource({
      type: 'postgres', url, entities: config.DATABASE_ENTITIES,
      migrations: config.DATABASE_MIGRATIONS, migrationsRun: true
    });
    await source.initialize();
    scopes = new (load('platform/database/typeorm-transaction-scopes').TypeOrmTransactionScopes)(source);
    scopes.onModuleInit();
    const operation = (slug: string, name: string) => new (load(`test-management/features/${slug}/${slug}.use-case`)[name])(source, scopes);
    catalog = new (load('test-management/public/catalog-search.facade').CatalogSearchFacade)(
      operation('initialize-catalog-search-index', 'InitializeCatalogSearchIndexUseCase'),
      operation('list-catalog-index-targets', 'ListCatalogIndexTargetsUseCase'),
      operation('get-catalog-embedding-input', 'GetCatalogEmbeddingInputUseCase'),
      operation('update-catalog-search-document', 'UpdateCatalogSearchDocumentUseCase'),
      operation('get-semantic-catalog-candidates', 'GetSemanticCatalogCandidatesUseCase'),
      operation('find-catalog-duplicates', 'FindCatalogDuplicatesUseCase'),
    );
    embedding = new (load('embedding/embedding.service').EmbeddingService)(source,
      { isReady: true, embed: async () => vector() }, cache, catalog, scopes);
    await embedding.onModuleInit();
    expect(embedding.isEnabled).toBe(true);
    semantic = new (load('embedding/semantic-search.service').SemanticSearchService)(source, embedding, catalog, scopes);
    const key = randomUUID();
    [{ id: projectId }] = await source.query('INSERT INTO projects (name,slug) VALUES ($1,$1) RETURNING id', [key]);
    [{ id: otherProjectId }] = await source.query('INSERT INTO projects (name,slug) VALUES ($1,$1) RETURNING id', [randomUUID()]);
    const [{ id: suiteId }] = await source.query('INSERT INTO test_suites (name,"projectId") VALUES ($1,$2) RETURNING id', ['Search suite', projectId]);
    [{ id: folderId }] = await source.query('INSERT INTO folders (name,"projectId","testSuiteId") VALUES ($1,$2,$3) RETURNING id', ['Search folder', projectId, suiteId]);
    const [{ id: smoke }] = await source.query('INSERT INTO tags (name,"projectId") VALUES ($1,$2) RETURNING id', ['Smoke', projectId]);
    const [{ id: regression }] = await source.query('INSERT INTO tags (name,"projectId") VALUES ($1,$2) RETURNING id', ['Regression', projectId]);
    cases = [];
    for (let i = 0; i < 8; i++) {
      const [{ id }] = await source.query(`INSERT INTO test_cases (title,content,"projectId","folderId",status,priority,"automationTestCoverage","isEmbedded")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [
        `Login checkout ${i}`, `Scenario: Login checkout ${i}\n  When I checkout\n  Then I see the order`,
        i === 5 ? otherProjectId : projectId, i === 3 || i === 5 ? null : folderId,
        i === 2 ? 'deprecated' : i === 3 ? 'draft' : 'active', i === 2 ? 'critical' : i === 3 ? 'medium' : 'high',
        i % 2 === 0 ? 'auto' : 'manual', i === 4,
      ]);
      cases.push(id);
      if (i !== 5) await source.query('INSERT INTO test_case_tags ("testCaseId","tagId") VALUES ($1,$2)', [id, i % 2 ? regression : smoke]);
      if (i === 7) await source.query('INSERT INTO test_case_tags ("testCaseId","tagId") VALUES ($1,$2)', [id, smoke]);
      await source.query('INSERT INTO test_case_metadata ("testCaseId",key,value) VALUES ($1,$2,$3)', [id, 'env', i % 2 ? 'staging' : 'PRODUCTION']);
      await catalog.updateSearchDocument({
        id, fingerprint: `fingerprint-${i}`, actionHashes: [`action-${i}`],
        text: { scenario: `Login checkout ${i}`, when: 'checkout order', then: 'order confirmed', given: '', tags: i % 2 ? 'Regression' : 'Smoke' }
      });
      if (i !== 6) await source.query('INSERT INTO test_case_embeddings (test_case_id,embedding) VALUES ($1,$2::vector)', [id, `[${vector(i).join(',')}]`]);
    }
  });
  afterAll(async () => {
    await source?.query('DELETE FROM projects WHERE id IN ($1,$2)', [projectId, otherProjectId]);
    scopes?.onModuleDestroy();
    await source?.destroy();
  });
  const params = (overrides = {}) => ({
    queryEmbedding: vector(), queryText: 'login checkout', queryTags: [], tagsAsFilter: true,
    weights: { vector: 0.7, bm25: 0.3, tag: 0 }, projectId, folderId: null, excludeId: null, limit: 20, ...overrides
  });

  it('matches the previous joined SQL scores, filtering and ordering across the search matrix', async () => {
    const matrix = [params(), params({ queryTags: ['sMoKe', 'REGRESSION'] }), params({ status: ['deprecated'] }),
    params({ status: [] }), params({ priority: ['high', 'critical'], automationTestCoverage: ['auto'] }),
    params({ folderId, metadata: [{ key: 'env', value: 'production' }] }),
    params({ projectId: null, excludeId: cases[0] }), params({ queryText: ' ' }),
    params({ queryTags: ['Smoke'], tagsAsFilter: false, weights: { vector: 0.6, bm25: 0.25, tag: 0.15 }, excludeId: cases[0] })];
    expect((await legacyHybridQuery(source, matrix[0])).length).toBeGreaterThan(0);
    for (const selection of matrix) {
      const expected = await legacyHybridQuery(source, selection);
      const actual = await semantic.runHybridQuery(selection);
      expect(actual).toEqual(expected);
    }
  });

  it('preserves pure-vector deprecated inclusion and missing-index target selection', async () => {
    const expected = await source.query(`SELECT tc.id FROM test_case_embeddings e JOIN test_cases tc ON tc.id=e.test_case_id
      WHERE tc."projectId"=$1 AND tc."isEmbedded"=false ORDER BY e.embedding <=> $2::vector LIMIT 20`, [projectId, `[${vector().join(',')}]`]);
    expect((await embedding.searchByText(projectId, 'login', 20)).map((row: any) => row.id)).toEqual(expected.map((row: any) => row.id));
    expect(expected.map((row: any) => row.id)).toContain(cases[2]);
    const missing = await source.query(`SELECT tc.id FROM test_cases tc LEFT JOIN test_case_embeddings e ON e.test_case_id=tc.id
      WHERE e.test_case_id IS NULL AND tc."projectId"=$1 ORDER BY tc.id`, [projectId]);
    const run = vi.spyOn(embedding, 'embedOne').mockResolvedValue(undefined);
    try {
      expect(await embedding.embedMissing(projectId)).toEqual({ total: missing.length, succeeded: missing.length, failed: 0 });
      expect(run.mock.calls.map(args => args[0])).toEqual(missing.map((row: any) => row.id));
    } finally { run.mockRestore(); }
  });

  it('keeps candidate scores, metadata and vectors in one snapshot during a concurrent catalog edit', async () => {
    const expected = await legacyHybridQuery(source, params());
    const other = source.createQueryRunner();
    await other.connect();
    const original = catalog.semanticCandidates.bind(catalog);
    const query = vi.spyOn(catalog, 'semanticCandidates').mockImplementationOnce(async (...args) => {
      const rows = await original(...args);
      await other.query('UPDATE test_cases SET title=$1 WHERE id=$2', ['Concurrent search title', cases[0]]);
      await other.query('UPDATE test_case_embeddings SET embedding=$1::vector WHERE test_case_id=$2', [`[${vector(42).join(',')}]`, cases[0]]);
      return rows;
    });
    try { expect(await semantic.runHybridQuery(params())).toEqual(expected); }
    finally {
      query.mockRestore();
      await other.query('UPDATE test_cases SET title=$1 WHERE id=$2', ['Login checkout 0', cases[0]]);
      await other.query('UPDATE test_case_embeddings SET embedding=$1::vector WHERE test_case_id=$2', [`[${vector().join(',')}]`, cases[0]]);
      await other.release();
    }
  });

  it('keeps coverage evidence catalog-owned with active/non-embedded, folder and tag predicates', async () => {
    const operation = new (load('test-management/features/get-catalog-coverage-analysis/get-catalog-coverage-analysis.use-case').GetCatalogCoverageAnalysisUseCase)(source);
    const [{ tagId }] = await source.query('SELECT "tagId" FROM test_case_tags WHERE "testCaseId"=$1', [cases[0]]);
    const evidence = await operation.execute({ projectId, folderId, tagIds: [tagId], query: 'Login' });
    expect(evidence.population).toEqual(expect.arrayContaining([{ category: 'auto', count: 2 }, { category: 'manual', count: 1 }]));
    expect(evidence.references.map((row: any) => row.id).sort((a: number, b: number) => a - b)).toEqual([cases[0], cases[6], cases[7]]);
  });

  it('loads catalog-owned embedding input and persists generated search evidence through its public contract', async () => {
    const input = await catalog.embeddingInput(cases[0]);
    expect(input).toMatchObject({ id: cases[0], tagNames: ['Smoke'], metadata: [{ key: 'env', value: 'PRODUCTION' }] });
    expect(await semantic.checkDuplicate('fingerprint-0', projectId)).toMatchObject([{ id: cases[0] }]);
    expect(await semantic.checkDuplicate('fingerprint-0', projectId, cases[0])).toEqual([]);
    await embedding.embedOne(cases[0]);
    const [document] = await source.query('SELECT fingerprint, action_hashes, search_vector::text AS text FROM test_cases WHERE id=$1', [cases[0]]);
    expect(document.fingerprint).toBeTruthy();
    expect(document.action_hashes.length).toBeGreaterThan(0);
    expect(document.text).toContain('checkout');
    expect(await catalog.embeddingInput(-1)).toBeNull();
  });
  it('keeps the persisted source vector and candidate vectors in the same similarity snapshot', async () => {
    const expected = await source.query(`SELECT tc.id, tc."refId", tc.title, tc."projectId", tc."folderId", tc.status, tc.priority,
      1 - (e.embedding <=> $1::vector) AS similarity
      FROM test_case_embeddings e JOIN test_cases tc ON tc.id=e.test_case_id
      WHERE tc."projectId"=$2 AND tc."isEmbedded"=false AND tc.id<>$3
      ORDER BY e.embedding <=> $1::vector LIMIT 20`, [`[${vector().join(',')}]`, projectId, cases[0]]);
    const other = source.createQueryRunner();
    await other.connect();
    const original = catalog.semanticCandidates.bind(catalog);
    const query = vi.spyOn(catalog, 'semanticCandidates').mockImplementationOnce(async (...args) => {
      await other.query('UPDATE test_case_embeddings SET embedding=$1::vector WHERE test_case_id=ANY($2::int[])',
        [`[${vector(42).join(',')}]`, [cases[0], cases[1]]]);
      return original(...args);
    });
    try { expect(await embedding.findSimilar(cases[0], projectId, 20)).toEqual(expected); }
    finally {
      query.mockRestore();
      await other.query('UPDATE test_case_embeddings SET embedding=$1::vector WHERE test_case_id=$2', [`[${vector().join(',')}]`, cases[0]]);
      await other.query('UPDATE test_case_embeddings SET embedding=$1::vector WHERE test_case_id=$2', [`[${vector(1).join(',')}]`, cases[1]]);
      await other.release();
    }
  });

  it('keeps projection memory bounded and the same global top pool across multiple catalog pages', async () => {
    const data = Array.from({ length: 1005 }, (_, i) => ({
      title: `Paged vector ${i}`,
      embedding: `[${vector(i >= 1000 ? 0.17 + (i - 1000) * 0.2 : 100 + i).join(',')}]`
    }));
    await source.query(`WITH data AS (
      SELECT * FROM jsonb_to_recordset($2::jsonb) AS row(title text, embedding text)
    ), inserted AS (
      INSERT INTO test_cases (title, "projectId", status)
      SELECT title, $1, 'active' FROM data RETURNING id, title
    ) INSERT INTO test_case_embeddings (test_case_id, embedding)
      SELECT inserted.id, data.embedding::vector FROM inserted JOIN data USING (title)`, [projectId, JSON.stringify(data)]);
    const selection = params({ queryText: ' ' });
    const expected = await legacyHybridQuery(source, selection);
    const pageSizes: number[] = [];
    const original = catalog.semanticCandidates.bind(catalog);
    const pages = vi.spyOn(catalog, 'semanticCandidates').mockImplementation(async (...args) => {
      const rows = await original(...args); pageSizes.push(rows.length); return rows;
    });
    try {
      expect(await semantic.runHybridQuery(selection)).toEqual(expected);
      expect(pageSizes.length).toBeGreaterThan(1);
      expect(Math.max(...pageSizes)).toBeLessThanOrEqual(1000);
      expect(expected.some(row => String(row.title).startsWith('Paged vector 100'))).toBe(true);
    } finally { pages.mockRestore(); }
  });

});
