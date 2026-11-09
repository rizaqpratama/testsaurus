import { Cache, CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { readCatalogSnapshot } from '../catalog-read-snapshot';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogSearchFacade } from '../../../test-management/public/catalog-search.facade';
import { MAX_CATALOG_SEARCH_PAGE_SIZE } from '../../../test-management/public/catalog-search.types';
import { EMBEDDING_PROVIDER, EmbeddingProvider } from './embedding-provider.interface';
import {
  buildActionHashes,
  buildEmbedText,
  buildSearchVectorParts,
  generateFingerprint,
  parseGherkin
} from './gherkin-parser';

export interface SimilarTestCase {
  id: number;
  refId: string;
  title: string;
  projectId: number;
  folderId: number | null;
  status: string;
  priority: string;
  similarity: number;
}

@Injectable()
export class EmbeddingService implements OnModuleInit {
  private readonly logger = new Logger(EmbeddingService.name);
  private vectorEnabled = false;

  constructor(
    private readonly dataSource: DataSource,
    @Inject(EMBEDDING_PROVIDER) private readonly provider: EmbeddingProvider,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly catalog: CatalogSearchFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
  ) {}

  private initialization?: Promise<void>;

  /** Resolves once the pgvector extension and embedding tables are set up; safe to await from other initializers. */
  ready(): Promise<void> {
    return (this.initialization ??= this.initialize());
  }

  onModuleInit(): Promise<void> {
    return this.ready();
  }

  private async initialize(): Promise<void> {
    if (!this.provider.isReady) {
      this.logger.warn('Embedding provider not ready — semantic embedding disabled');
      return;
    }

    try {
      await this.dataSource.query('CREATE EXTENSION IF NOT EXISTS vector');
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS test_case_embeddings (
          test_case_id INTEGER PRIMARY KEY
            REFERENCES test_cases(id) ON DELETE CASCADE,
          embedding    vector(768) NOT NULL,
          embedded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_tce_embedding
          ON test_case_embeddings
          USING hnsw (embedding vector_cosine_ops)
      `);
      await this.catalog.initializeSearchIndex();
      this.vectorEnabled = true;
      this.logger.log('pgvector extension ready, embedding service active');
    } catch (err: any) {
      this.logger.warn(
        `pgvector not available — semantic search disabled: ${err.message}`,
      );
    }
  }

  // ── Public API ────────────────────────────────────────────────────────────

  /**
   * Fire-and-forget: generate and persist embedding for one test case.
   * Called after create/update when title or content changes.
   */
  scheduleEmbed(testCaseId: number): void {
    if (!this.vectorEnabled) return;
    this.cache.del(`similar:${testCaseId}`);
    this.embedOne(testCaseId).catch((err) =>
      this.logger.error(`Failed to embed TC-${testCaseId}: ${err.message}`),
    );
  }

  /**
   * Re-embed all test cases in a project (batch job, SuperAdmin only).
   * Rate-limited to max 50 embeddings per minute.
   */
  async reembedProject(
    projectId: number,
  ): Promise<{ total: number; succeeded: number; failed: number }> {
    if (!this.vectorEnabled) {
      return { total: 0, succeeded: 0, failed: 0 };
    }

    const ids = await this.catalog.indexTargets(projectId);
    return this.embedEach(ids, 'reembed');
  }

  /**
   * Embed only test cases that have no vector yet (batch job, SuperAdmin only).
   *
   * The hybrid search inner-joins test_case_embeddings, so an unembedded case
   * is invisible to semantic search entirely. Distinct from reembedProject,
   * which would spend an API call per existing row to close the same gap.
   *
   * Pass no projectId to sweep every project.
   */
  async embedMissing(
    projectId?: number,
  ): Promise<{ total: number; succeeded: number; failed: number }> {
    if (!this.vectorEnabled) {
      return { total: 0, succeeded: 0, failed: 0 };
    }

    const ids = await readCatalogSnapshot(this.dataSource, this.transactions, async () => {
      const ids = await this.catalog.indexTargets(projectId, this.transactions.current());
      const rows = await this.dataSource.query<Array<{ test_case_id: number }>>(
        'SELECT test_case_id FROM test_case_embeddings WHERE test_case_id = ANY($1::int[])', [ids]);
      const indexed = new Set(rows.map(row => row.test_case_id));
      return ids.filter(id => !indexed.has(id)).sort((a, b) => a - b);
    });

    this.logger.log(
      `embedMissing: ${ids.length} test case(s) without an embedding` +
        (projectId ? ` in project ${projectId}` : ' across all projects'),
    );

    return this.embedEach(ids, 'embedMissing');
  }

  /** Shared batch loop: embeds ids serially, pausing 60 s after every 50. */
  private async embedEach(
    ids: number[],
    label: string,
  ): Promise<{ total: number; succeeded: number; failed: number }> {
    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < ids.length; i++) {
      try {
        await this.embedOne(ids[i]);
        succeeded++;
      } catch (err: any) {
        this.logger.error(`${label} TC-${ids[i]}: ${err.message}`);
        failed++;
      }
      // Rate limit: pause 60 s after every 50 embeddings
      if ((i + 1) % 50 === 0 && i + 1 < ids.length) {
        await new Promise((r) => setTimeout(r, 60_000));
      }
    }

    return { total: ids.length, succeeded, failed };
  }

  get isEnabled(): boolean {
    return this.vectorEnabled;
  }

  /**
   * Pure vector similarity search — used by AI generation/chat services for context lookup.
   * For user-facing search, prefer SemanticSearchService.search() which adds BM25 + tag scoring.
   */
  async searchByText(
    projectId: number,
    queryText: string,
    limit = 20,
  ): Promise<SimilarTestCase[]> {
    if (!this.vectorEnabled) return [];

    const queryEmbedding = await this.generateEmbedding(queryText, 'RETRIEVAL_QUERY');
    if (!queryEmbedding) return [];

    const vectorLiteral = `[${queryEmbedding.join(',')}]`;

    return this.vectorMatches(vectorLiteral, projectId, null, limit);
  }

  /**
   * Find similar test cases by vector distance — used by AI chat for context lookup.
   * For user-facing search, prefer SemanticSearchService.findSimilar() which adds hybrid scoring.
   */
  async findSimilar(
    testCaseId: number,
    projectId: number,
    limit = 10,
  ): Promise<SimilarTestCase[]> {
    if (!this.vectorEnabled) return [];

    return readCatalogSnapshot(this.dataSource, this.transactions, async () => {
      const rows = await this.dataSource.query<{ embedding: string }[]>(
        `SELECT embedding FROM test_case_embeddings WHERE test_case_id = $1`,
        [testCaseId],
      );
      if (!rows.length) return [];
  
      return this.vectorMatches(rows[0].embedding, projectId, testCaseId, limit);
    });
  }



  private async vectorMatches(vector: string, projectId: number, excludeId: number | null, limit: number): Promise<SimilarTestCase[]> {
    return readCatalogSnapshot(this.dataSource, this.transactions, async () => {
      let best: Array<SimilarTestCase & { distance: number }> = [];
      let afterId: number | undefined;
      while (true) {
        const candidates = await this.catalog.semanticCandidates({
          queryText: ' ', queryTags: [],
          tagsAsFilter: false, scoreTagOverlap: false, includeDeprecated: true, projectId, excludeId
        }, this.transactions.current(), { afterId, size: MAX_CATALOG_SEARCH_PAGE_SIZE });
        const rows = await this.dataSource.query<Array<SimilarTestCase & { distance: number }>>(`SELECT tc.id, tc."refId", tc.title,
        tc."projectId", tc."folderId", tc.status, tc.priority,
        1 - (tce.embedding <=> $1::vector) AS similarity, (tce.embedding <=> $1::vector) AS distance
        FROM test_case_embeddings tce
        JOIN jsonb_to_recordset($2::jsonb) AS tc(id int, "refId" text, title text,
          "projectId" int, "folderId" int, status text, priority text) ON tc.id = tce.test_case_id
        ORDER BY tce.embedding <=> $1::vector LIMIT $3`, [vector, JSON.stringify(candidates), limit]);
        best = [...best, ...rows].sort((a, b) => a.distance - b.distance).slice(0, limit);
        if (candidates.length < MAX_CATALOG_SEARCH_PAGE_SIZE) break;
        const next = candidates[candidates.length - 1].id;
        if (afterId !== undefined && next <= afterId) throw new Error('Catalog candidate cursor did not advance');
        afterId = next;
      }
      return best.map(({ distance, ...row }) => row);
    });
  }

  // ── Embedding generation ──────────────────────────────────────────────────

  async generateEmbedding(
    text: string,
    taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY' = 'RETRIEVAL_DOCUMENT',
  ): Promise<number[] | null> {
    return this.provider.embed(text, taskType);
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  /**
   * Load the full test case (with tags + metadata), parse Gherkin, build weighted
   * embed text, generate & store embedding, then update search_vector and fingerprint.
   */
  async embedOne(testCaseId: number): Promise<void> {
    const row = await this.catalog.embeddingInput(testCaseId);
    if (!row) throw new Error(`TestCase ${testCaseId} not found`);
    const tagNames = row.tagNames;
    const metadata = row.metadata;

    // Parse Gherkin and build weighted embed text
    const parsed = parseGherkin(row.content ?? '');
    const embedText = buildEmbedText(parsed, tagNames, metadata);
    const fallbackText = `${row.title}\n\n${row.content ?? ''}`.trim();
    const textToEmbed = embedText.trim() || fallbackText;

    // Generate embedding
    const vector = await this.generateEmbedding(textToEmbed, 'RETRIEVAL_DOCUMENT');
    if (!vector) throw new Error('Embedding provider returned null');

    const vectorLiteral = `[${vector.join(',')}]`;

    // Upsert embedding
    await this.dataSource.query(
      `
      INSERT INTO test_case_embeddings (test_case_id, embedding, embedded_at)
      VALUES ($1, $2::vector, NOW())
      ON CONFLICT (test_case_id)
      DO UPDATE SET embedding = EXCLUDED.embedding, embedded_at = NOW()
      `,
      [testCaseId, vectorLiteral],
    );

    // Generate fingerprint, search_vector parts, and action hashes
    const fingerprint = generateFingerprint(parsed.whenSteps, parsed.thenSteps);
    const actionHashes = buildActionHashes(parsed.whenSteps, parsed.thenSteps);
    const sv = buildSearchVectorParts(parsed, tagNames);

    await this.catalog.updateSearchDocument({ id: testCaseId, fingerprint: fingerprint ?? '', actionHashes,
      text: { scenario: sv.titleA || '', when: sv.whenB || '', then: sv.thenB || '',
        given: sv.givenC || '', tags: sv.tagsD || '' } });
  }
}
