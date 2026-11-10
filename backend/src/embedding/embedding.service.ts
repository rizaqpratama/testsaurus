import { Injectable, OnModuleInit, Logger, Inject } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import {
  parseGherkin,
  buildEmbedText,
  generateFingerprint,
  buildSearchVectorParts,
  buildActionHashes,
  MetadataEntry,
} from './gherkin-parser';
import { EmbeddingProvider, EMBEDDING_PROVIDER } from './embedding-provider.interface';
import { GeminiEmbeddingProvider } from './providers/gemini-embedding.provider';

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
  ) {}

  async onModuleInit(): Promise<void> {
    if (!(this.provider as GeminiEmbeddingProvider).isReady) {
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
      // Add search_vector and fingerprint columns for hybrid search
      await this.dataSource.query(`
        ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS search_vector TSVECTOR
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_test_cases_search_vector
          ON test_cases USING gin(search_vector)
      `);
      await this.dataSource.query(`
        ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS fingerprint TEXT
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_test_cases_fingerprint
          ON test_cases(fingerprint)
      `);
      await this.dataSource.query(`
        ALTER TABLE test_cases ADD COLUMN IF NOT EXISTS action_hashes TEXT[] DEFAULT '{}'
      `);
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

    const rows = await this.dataSource.query<{ id: number }[]>(
      `SELECT id FROM test_cases WHERE "projectId" = $1 AND "deletedAt" IS NULL`,
      [projectId],
    );

    return this.embedEach(rows.map((r) => r.id), 'reembed');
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

    const rows = await this.dataSource.query<{ id: number }[]>(
      `SELECT tc.id
       FROM test_cases tc
       LEFT JOIN test_case_embeddings e ON e.test_case_id = tc.id
       WHERE e.test_case_id IS NULL
         AND tc."deletedAt" IS NULL
         AND ($1::int IS NULL OR tc."projectId" = $1)
       ORDER BY tc.id`,
      [projectId ?? null],
    );

    this.logger.log(
      `embedMissing: ${rows.length} test case(s) without an embedding` +
        (projectId ? ` in project ${projectId}` : ' across all projects'),
    );

    return this.embedEach(rows.map((r) => r.id), 'embedMissing');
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

    return this.dataSource.query<SimilarTestCase[]>(
      `
      SELECT
        tc.id,
        tc."refId",
        tc.title,
        tc."projectId",
        tc."folderId",
        tc.status,
        tc.priority,
        1 - (tce.embedding <=> $1::vector) AS similarity
      FROM test_case_embeddings tce
      JOIN test_cases tc ON tc.id = tce.test_case_id
      WHERE tc."projectId" = $2
        AND tc."isEmbedded" = false
        AND tc."deletedAt" IS NULL
      ORDER BY tce.embedding <=> $1::vector
      LIMIT $3
      `,
      [vectorLiteral, projectId, limit],
    );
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

    const rows = await this.dataSource.query<{ embedding: string }[]>(
      `SELECT embedding FROM test_case_embeddings WHERE test_case_id = $1`,
      [testCaseId],
    );
    if (!rows.length) return [];

    return this.dataSource.query<SimilarTestCase[]>(
      `
      SELECT
        tc.id,
        tc."refId",
        tc.title,
        tc."projectId",
        tc."folderId",
        tc.status,
        tc.priority,
        1 - (tce.embedding <=> $1::vector) AS similarity
      FROM test_case_embeddings tce
      JOIN test_cases tc ON tc.id = tce.test_case_id
      WHERE tc."projectId" = $2
        AND tce.test_case_id <> $3
        AND tc."isEmbedded" = false
        AND tc."deletedAt" IS NULL
      ORDER BY tce.embedding <=> $1::vector
      LIMIT $4
      `,
      [rows[0].embedding, projectId, testCaseId, limit],
    );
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
    // Load TC with tags and metadata in one query
    const rows = await this.dataSource.query<
      {
        id: number;
        title: string;
        content: string;
        tag_names: string | null;
        metadata: string | null;
      }[]
    >(
      `
      SELECT
        tc.id,
        tc.title,
        tc.content,
        array_to_json(array_agg(DISTINCT t.name) FILTER (WHERE t.id IS NOT NULL)) AS tag_names,
        json_agg(DISTINCT jsonb_build_object('key', tcm.key, 'value', tcm.value))
          FILTER (WHERE tcm.id IS NOT NULL) AS metadata
      FROM test_cases tc
      LEFT JOIN test_case_tags tct ON tct."testCaseId" = tc.id
      LEFT JOIN tags t ON t.id = tct."tagId"
      LEFT JOIN test_case_metadata tcm ON tcm."testCaseId" = tc.id
      WHERE tc.id = $1
      GROUP BY tc.id
      `,
      [testCaseId],
    );
    if (!rows.length) throw new Error(`TestCase ${testCaseId} not found`);

    const row = rows[0];
    const tagNames: string[] = Array.isArray(row.tag_names)
      ? row.tag_names
      : row.tag_names ? JSON.parse(row.tag_names) : [];
    const metadata: MetadataEntry[] = Array.isArray(row.metadata)
      ? row.metadata
      : row.metadata ? (JSON.parse(row.metadata) as MetadataEntry[]) : [];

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

    await this.dataSource.query(
      `
      UPDATE test_cases SET
        fingerprint = $2,
        action_hashes = $3,
        search_vector =
          setweight(to_tsvector('english', $4), 'A') ||
          setweight(to_tsvector('english', $5), 'B') ||
          setweight(to_tsvector('english', $6), 'B') ||
          setweight(to_tsvector('english', $7), 'C') ||
          setweight(to_tsvector('english', $8), 'D')
      WHERE id = $1
      `,
      [
        testCaseId,
        fingerprint ?? '',
        actionHashes,
        sv.titleA || '',
        sv.whenB || '',
        sv.thenB || '',
        sv.givenC || '',
        sv.tagsD || '',
      ],
    );
  }
}
