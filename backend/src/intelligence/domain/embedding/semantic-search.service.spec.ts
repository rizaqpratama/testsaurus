import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { catalogSearchFixture } from '../../../../test/fixtures/catalog-search.fixture';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope } from '../../../platform/public/database-transaction-scopes';
import { CatalogSearchFacade } from '../../../test-management/public/catalog-search.facade';
import { EmbeddingService } from './embedding.service';
import { SemanticSearchService } from './semantic-search.service';

/** Concatenated SQL of every query issued, for predicate assertions. */
const sqlOf = (ds: { query: { mock: { calls: unknown[][] } } }): string =>
  ds.query.mock.calls.map((c) => String(c[0])).join('\n');

const paramsOf = (ds: { query: { mock: { calls: unknown[][] } } }): unknown[][] =>
  ds.query.mock.calls.map((c) => (c[1] as unknown[]) ?? []);

describe('SemanticSearchService', () => {
  let service: SemanticSearchService;
  let dataSource: { query: ReturnType<typeof vi.fn> };
  let embedding: { isEnabled: boolean; generateEmbedding: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn().mockResolvedValue([]) };
    embedding = {
      isEnabled: true,
      generateEmbedding: vi.fn().mockResolvedValue([0.1, 0.2, 0.3]),
    };

    const scopes = { current: () => ({} as DatabaseTransactionScope), within: (_scope: unknown, work: () => Promise<any>) => work() };
    const catalog = catalogSearchFixture(dataSource as unknown as DataSource, scopes);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SemanticSearchService,
        { provide: CatalogSearchFacade, useValue: catalog },
        { provide: DATABASE_TRANSACTION_SCOPES, useValue: scopes },
        { provide: DataSource, useValue: dataSource },
        { provide: EmbeddingService, useValue: embedding },
      ],
    }).compile();

    service = module.get(SemanticSearchService);
  });

  describe('isEnabled', () => {
    it('mirrors the embedding service', () => {
      expect(service.isEnabled).toBe(true);
      embedding.isEnabled = false;
      expect(service.isEnabled).toBe(false);
    });

    it('short-circuits search without touching the database', async () => {
      embedding.isEnabled = false;
      await expect(service.search({ query: 'x', projectId: 1 })).resolves.toEqual([]);
      expect(dataSource.query).not.toHaveBeenCalled();
    });
  });

  describe('search — tags as a hard filter', () => {
    it('narrows to cases carrying a selected tag, with ANY semantics', async () => {
      await service.search({ query: 'login', projectId: 1, tags: ['Smoke', 'REGRESSION'] });

      const sql = sqlOf(dataSource);
      expect(sql).toContain('EXISTS');
      expect(sql).toContain('"test_case_tags" ftct');
      expect(sql).toContain('LOWER(ft."name") = ANY(');

      // Lowercased at bind time so the comparison needs no per-row LOWER().
      expect(paramsOf(dataSource)[0]).toContainEqual(['smoke', 'regression']);
    });

    it('ranks on vector 0.70 + bm25 0.30 and drops the tag term', async () => {
      await service.search({ query: 'login', projectId: 1, tags: ['smoke'] });

      const sql = sqlOf(dataSource);
      expect(sql).toContain('sub.vector_score * 0.7 + sub.bm25_score * 0.3');
      expect(sql).not.toContain('sub.tag_score * 0.15');
      // The expensive Jaccard subquery is skipped entirely when unweighted.
      expect(sql).not.toContain('intersect_q');
      expect(sql).toContain('0::float AS "tagScore"');
    });

    it('binds no tags parameter when none are selected', async () => {
      await service.search({ query: 'login', projectId: 1 });

      const sql = sqlOf(dataSource);
      expect(sql).not.toContain('ftct');
      // Postgres rejects a bind supplying more parameters than the statement
      // references, so an unused tags param would break every tagless search.
      expect(sql).not.toContain('$3::text[]');
      expect(paramsOf(dataSource)[0]).not.toContainEqual([]);
    });

    it('keeps folder and metadata as hard filters', async () => {
      await service.search({
        query: 'login',
        projectId: 1,
        folderId: 7,
        metadata: [{ key: 'env', value: 'prod' }],
      });

      const sql = sqlOf(dataSource);
      expect(sql).toContain('tc."folderId" =');
      expect(sql).toContain('"test_case_metadata" sm');
      expect(paramsOf(dataSource)[0]).toContain('env');
      expect(paramsOf(dataSource)[0]).toContain('%prod%');
    });

    it('keeps the implicit embedded/deprecated exclusions', async () => {
      await service.search({ query: 'login', projectId: 1 });

      const sql = sqlOf(dataSource);
      expect(sql).toContain('tc."isEmbedded" = false');
      expect(sql).toContain(`tc.status != 'deprecated'`);
    });

    it('lets an explicit status filter replace the deprecated exclusion', async () => {
      await service.search({ query: 'login', projectId: 1, status: ['deprecated'] });

      const sql = sqlOf(dataSource);
      // Kept, the filter would be a visible control that can never match.
      expect(sql).not.toContain(`tc.status != 'deprecated'`);
      expect(sql).toContain('tc.status = ANY(');
      expect(paramsOf(dataSource)[0]).toContainEqual(['deprecated']);
      // The embedded exclusion is unrelated and stays.
      expect(sql).toContain('tc."isEmbedded" = false');
    });

    it('keeps the deprecated exclusion when status is empty', async () => {
      await service.search({ query: 'login', projectId: 1, status: [] });

      expect(sqlOf(dataSource)).toContain(`tc.status != 'deprecated'`);
    });

    it('filters priority and coverage against every selected value', async () => {
      await service.search({
        query: 'login',
        projectId: 1,
        priority: ['high', 'critical'],
        automationTestCoverage: ['auto'],
      });

      const sql = sqlOf(dataSource);
      expect(sql).toContain('tc.priority = ANY(');
      expect(sql).toContain('tc."automationTestCoverage" = ANY(');
      expect(paramsOf(dataSource)[0]).toContainEqual(['high', 'critical']);
      expect(paramsOf(dataSource)[0]).toContainEqual(['auto']);
    });

    it('pulls a candidate pool larger than topK so MMR has room', async () => {
      await service.search({ query: 'login', projectId: 1, topK: 50 });

      // Last bound param is the LIMIT.
      const calls = paramsOf(dataSource);
      const params = calls[calls.length - 1];
      expect(params[params.length - 1]).toBe(100);
    });
  });

  describe('findSimilar — tags stay a scoring signal', () => {
    beforeEach(() => {
      dataSource.query.mockImplementation(async (sql: string) => {
        if (String(sql).includes('SELECT embedding::text')) return [{ embedding_str: '[0.1,0.2,0.3]' }];
        if (String(sql).includes('array_to_json')) {
          return [{
            embedding_str: '[0.1,0.2,0.3]',
            title: 'Source',
            content: 'Scenario: Source\nWhen I act\nThen I assert',
            tag_names: ['smoke'],
            action_hashes: [],
          }];
        }
        return [];
      });
    });

    it('does not filter by the source case tags', async () => {
      await service.findSimilar(1, 10);

      // Narrowing to the source's own tags would hide differently-tagged
      // relatives, which is the entire point of "similar".
      expect(sqlOf(dataSource)).not.toContain('ftct');
    });

    it('retains the 0.60 / 0.25 / 0.15 weighting and the Jaccard term', async () => {
      await service.findSimilar(1, 10);

      const sql = sqlOf(dataSource);
      expect(sql).toContain('sub.vector_score * 0.6 + sub.bm25_score * 0.25 + sub.tag_score * 0.15');
      expect(sql).toContain('intersect_q');
    });
  });
});
