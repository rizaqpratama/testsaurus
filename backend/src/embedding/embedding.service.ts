import { Injectable, OnModuleInit, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { GoogleGenAI } from "@google/genai";
import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';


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
  private genAI: GoogleGenAI | null = null;
  private readonly MODEL = 'gemini-embedding-001';
  private readonly DIMENSIONS = 768;

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {}

  async onModuleInit(): Promise<void> {
    const apiKey = this.config.get<string>('GOOGLE_API_KEY');
    if (!apiKey) {
      this.logger.warn('GOOGLE_API_KEY not set — semantic embedding disabled');
      return;
    }
    this.genAI = new GoogleGenAI({ apiKey });

    try {
      await this.dataSource.query('CREATE EXTENSION IF NOT EXISTS vector');
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS test_case_embeddings (
          test_case_id INTEGER PRIMARY KEY
            REFERENCES test_cases(id) ON DELETE CASCADE,
          embedding    vector(${this.DIMENSIONS}) NOT NULL,
          embedded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_tce_embedding
          ON test_case_embeddings
          USING hnsw (embedding vector_cosine_ops)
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
  scheduleEmbed(testCaseId: number, title: string, content: string): void {
    if (!this.vectorEnabled || !this.genAI) return;
    this.cache.del(`similar:${testCaseId}`);
    this.embedOne(testCaseId, title, content).catch((err) =>
      this.logger.error(`Failed to embed TC-${testCaseId}: ${err.message}`),
    );
  }

  /**
   * Find semantically similar test cases in the same project.
   */
  async findSimilar(
    testCaseId: number,
    projectId: number,
    limit = 10,
  ): Promise<SimilarTestCase[]> {
    if (!this.vectorEnabled || !this.genAI) return [];

    const cacheKey = `similar:${testCaseId}`;
    const hit = await this.cache.get<SimilarTestCase[]>(cacheKey);
    if (hit) return hit;

    const rows = await this.dataSource.query<{ embedding: string }[]>(
      `SELECT embedding FROM test_case_embeddings WHERE test_case_id = $1`,
      [testCaseId],
    );
    if (!rows.length) return [];

    const result = await this.dataSource.query<SimilarTestCase[]>(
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
      ORDER BY tce.embedding <=> $1::vector
      LIMIT $4
      `,
      [rows[0].embedding, projectId, testCaseId, limit],
    );
    await this.cache.set(cacheKey, result, 1_800_000);
    return result;
  }

  /**
   * Semantic search by free-form text query within a project.
   */
  async searchByText(
    projectId: number,
    queryText: string,
    limit = 20,
  ): Promise<SimilarTestCase[]> {
    if (!this.vectorEnabled || !this.genAI) return [];

    const queryEmbedding = await this.generateEmbedding(queryText);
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
      ORDER BY tce.embedding <=> $1::vector
      LIMIT $3
      `,
      [vectorLiteral, projectId, limit],
    );
  }

  /**
   * Re-embed all test cases in a project (batch job, SuperAdmin only).
   */
  async reembedProject(
    projectId: number,
  ): Promise<{ total: number; succeeded: number; failed: number }> {
    if (!this.vectorEnabled || !this.genAI) {
      return { total: 0, succeeded: 0, failed: 0 };
    }

    const rows = await this.dataSource.query<
      { id: number; title: string; content: string }[]
    >(
      `SELECT id, title, content FROM test_cases WHERE "projectId" = $1`,
      [projectId],
    );

    let succeeded = 0;
    let failed = 0;

    for (const row of rows) {
      try {
        await this.embedOne(row.id, row.title, row.content);
        succeeded++;
      } catch (err: any) {
        this.logger.error(`reembed TC-${row.id}: ${err.message}`);
        failed++;
      }
    }

    return { total: rows.length, succeeded, failed };
  }

  get isEnabled(): boolean {
    return this.vectorEnabled && this.genAI !== null;
  }

  // ── Private helpers ───────────────────────────────────────────────────────

  private async embedOne(
    testCaseId: number,
    title: string,
    content: string,
  ): Promise<void> {
    const text = `${title}\n\n${content}`.trim();
    const vector = await this.generateEmbedding(text);
    if (!vector) throw new Error('Gemini returned null embedding');

    const vectorLiteral = `[${vector.join(',')}]`;
    await this.dataSource.query(
      `
      INSERT INTO test_case_embeddings (test_case_id, embedding, embedded_at)
      VALUES ($1, $2::vector, NOW())
      ON CONFLICT (test_case_id)
      DO UPDATE SET embedding = EXCLUDED.embedding, embedded_at = NOW()
      `,
      [testCaseId, vectorLiteral],
    );
  }

  async generateEmbedding(text: string): Promise<number[] | null> {
    try {
      const response = await this.genAI!.models.embedContent({
        model: this.MODEL,
        contents: text,
        config: { outputDimensionality: 768 },
      });

      return response.embeddings[0].values;
    } catch (err: any) {
      this.logger.error(`Gemini embedding error: ${err.message}`);
      return null;
    }
  }
}
