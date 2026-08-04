import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { EmbeddingService, SimilarTestCase } from './embedding.service';
import { parseGherkin, generateFingerprint, bagJaccardSimilarity } from './gherkin-parser';
import { maximalMarginalRelevance, MmrCandidate } from './mmr';

// ── Public interfaces ─────────────────────────────────────────────────────────

export interface SearchOptions {
  query: string;
  projectId: number;
  tags?: string[];
  status?: string;
  priority?: string;
  folderId?: number;
  /** Key/value pairs; value matched as a case-insensitive substring. */
  metadata?: { key: string; value: string }[];
  scope?: 'project' | 'all';
  topK?: number;
}

export interface SearchResult {
  testCase: SimilarTestCase;
  hybridScore: number;
  vectorScore: number;
  bm25Score: number;
  tagScore: number;
}

// Internal row type returned from the hybrid SQL query
interface HybridRow {
  id: number;
  refId: string;
  title: string;
  projectId: number;
  folderId: number | null;
  status: string;
  priority: string;
  embedding_str: string;
  vector_score: string;
  bm25_score: string;
  tag_score: string;
  action_hashes: string[] | null;
}

@Injectable()
export class SemanticSearchService {
  private readonly logger = new Logger(SemanticSearchService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly embeddingService: EmbeddingService,
  ) {}

  get isEnabled(): boolean {
    return this.embeddingService.isEnabled;
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  /**
   * Hybrid semantic search: vector (60%) + BM25 (25%) + tag Jaccard (15%),
   * followed by MMR reranking for diversity.
   */
  async search(options: SearchOptions): Promise<SearchResult[]> {
    if (!this.isEnabled) return [];

    const { query, projectId, tags = [], status, priority, folderId, metadata, scope = 'project', topK = 10 } = options;

    const queryEmbedding = await this.embeddingService.generateEmbedding(
      query,
      'RETRIEVAL_QUERY',
    );
    if (!queryEmbedding) return [];

    const candidates = await this.runHybridQuery({
      queryEmbedding,
      queryText: query,
      queryTags: tags,
      projectId: scope === 'all' ? null : projectId,
      status: status ?? null,
      priority: priority ?? null,
      folderId: folderId ?? null,
      metadata,
      excludeId: null,
      limit: 20,
    });

    return this.rerank(queryEmbedding, candidates, topK);
  }

  /**
   * Find test cases similar to a given test case, using the hybrid query + MMR.
   * Replaces the old pure-vector findSimilar.
   */
  async findSimilar(
    testCaseId: number,
    projectId: number,
    limit = 10,
  ): Promise<SearchResult[]> {
    if (!this.isEnabled) return [];

    // Load the source TC's embedding, text, tags, and action hashes
    const sourceRows = await this.dataSource.query<
      {
        embedding_str: string;
        title: string;
        content: string;
        tag_names: string | null;
        action_hashes: string[] | null;
      }[]
    >(
      `
      SELECT
        tce.embedding::text AS embedding_str,
        tc.title,
        tc.content,
        tc.action_hashes,
        array_to_json(array_agg(DISTINCT t.name) FILTER (WHERE t.id IS NOT NULL)) AS tag_names
      FROM test_cases tc
      JOIN test_case_embeddings tce ON tce.test_case_id = tc.id
      LEFT JOIN test_case_tags tct ON tct."testCaseId" = tc.id
      LEFT JOIN tags t ON t.id = tct."tagId"
      WHERE tc.id = $1
      GROUP BY tc.id, tce.embedding
      `,
      [testCaseId],
    );

    if (!sourceRows.length) return [];

    const src = sourceRows[0];
    const queryEmbedding = parseVectorString(src.embedding_str);
    const tagNames: string[] = Array.isArray(src.tag_names)
      ? src.tag_names
      : src.tag_names ? JSON.parse(src.tag_names) : [];
    const sourceActionHashes: string[] = parseActionHashes(src.action_hashes);

    // Build BM25 query text from source TC's parsed Gherkin
    const parsed = parseGherkin(src.content ?? '');
    const queryText = [parsed.scenario, ...parsed.whenSteps, ...parsed.thenSteps]
      .filter(Boolean)
      .join(' ');

    const candidates = await this.runHybridQuery({
      queryEmbedding,
      queryText: queryText || src.title,
      queryTags: tagNames,
      projectId,
      status: null,
      priority: null,
      folderId: null,
      excludeId: testCaseId,
      limit: 20,
    });

    return this.rerankWithJaccard(queryEmbedding, sourceActionHashes, candidates, Math.min(limit, 50));
  }

  /**
   * Check if a fingerprint already exists in the project.
   * Returns matching test case stubs (id, refId, title).
   * Pass excludeId to skip the just-created TC.
   */
  async checkDuplicate(
    fingerprint: string,
    projectId: number,
    excludeId?: number,
  ): Promise<{ id: number; refId: string; title: string }[]> {
    if (!fingerprint) return [];

    const rows = await this.dataSource.query<{ id: number; refId: string; title: string }[]>(
      `
      SELECT id, "refId", title
      FROM test_cases
      WHERE fingerprint = $1
        AND "projectId" = $2
        ${excludeId != null ? 'AND id != $3' : ''}
      `,
      excludeId != null ? [fingerprint, projectId, excludeId] : [fingerprint, projectId],
    );

    return rows;
  }

  // ── Hybrid SQL query ────────────────────────────────────────────────────────

  private async runHybridQuery(params: {
    queryEmbedding: number[];
    queryText: string;
    queryTags: string[];
    projectId: number | null;
    status: string | null;
    priority: string | null;
    folderId: number | null;
    metadata?: { key: string; value: string }[];
    excludeId: number | null;
    limit: number;
  }): Promise<HybridRow[]> {
    const { queryEmbedding, queryText, queryTags, projectId, status, priority, folderId, metadata, excludeId, limit } =
      params;

    const vectorLiteral = `[${queryEmbedding.join(',')}]`;
    const safeQueryText = queryText.trim() || ' ';
    const tagsParam = queryTags.length ? queryTags : [];

    // Build dynamic WHERE conditions
    const conditions: string[] = [
      `tc."isEmbedded" = false`,
      `tc.status != 'deprecated'`,
    ];
    const queryParams: any[] = [vectorLiteral, safeQueryText, tagsParam];
    let paramIdx = 4;

    if (projectId != null) {
      conditions.push(`tc."projectId" = $${paramIdx++}`);
      queryParams.push(projectId);
    }
    if (status) {
      conditions.push(`tc.status = $${paramIdx++}`);
      queryParams.push(status);
    }
    if (priority) {
      conditions.push(`tc.priority = $${paramIdx++}`);
      queryParams.push(priority);
    }
    if (folderId != null) {
      conditions.push(`tc."folderId" = $${paramIdx++}`);
      queryParams.push(folderId);
    }
    if (excludeId != null) {
      conditions.push(`tc.id != $${paramIdx++}`);
      queryParams.push(excludeId);
    }
    // Applied here rather than post-filtering the ranked candidates: only 20
    // rows survive to the reranker, so filtering afterwards would usually
    // return nothing.
    for (const m of metadata ?? []) {
      conditions.push(`EXISTS (
        SELECT 1 FROM "test_case_metadata" sm
        WHERE sm."testCaseId" = tc."id"
          AND sm."key" = $${paramIdx++}
          AND sm."value" ILIKE $${paramIdx++}
      )`);
      queryParams.push(m.key, `%${m.value}%`);
    }
    queryParams.push(limit);
    const limitIdx = paramIdx;

    const whereClause = conditions.join(' AND ');

    const sql = `
      SELECT
        sub.id,
        sub."refId",
        sub.title,
        sub."projectId",
        sub."folderId",
        sub.status,
        sub.priority,
        sub.embedding_str,
        sub.vector_score,
        sub.bm25_score,
        sub.tag_score,
        sub.action_hashes,
        sub.vector_score * 0.60 + sub.bm25_score * 0.25 + sub.tag_score * 0.15 AS hybrid_score
      FROM (
        SELECT
          tc.id,
          tc."refId",
          tc.title,
          tc."projectId",
          tc."folderId",
          tc.status,
          tc.priority,
          tce.embedding::text AS embedding_str,
          tc.action_hashes,
          (1 - (tce.embedding <=> $1::vector)) AS vector_score,
          COALESCE(ts_rank(tc.search_vector, plainto_tsquery('english', $2)), 0) AS bm25_score,
          COALESCE(
            (
              SELECT COUNT(*)::float
              FROM (
                SELECT LOWER(t2.name) AS name
                FROM tags t2
                JOIN test_case_tags tct2 ON tct2."tagId" = t2.id
                WHERE tct2."testCaseId" = tc.id
                INTERSECT
                SELECT LOWER(unnest($3::text[]))
              ) intersect_q
            ) /
            NULLIF(
              (
                SELECT COUNT(*)
                FROM (
                  SELECT LOWER(t2.name) AS name
                  FROM tags t2
                  JOIN test_case_tags tct2 ON tct2."tagId" = t2.id
                  WHERE tct2."testCaseId" = tc.id
                  UNION
                  SELECT LOWER(unnest($3::text[]))
                ) union_q
              )::float,
              0
            ),
            0
          ) AS tag_score
        FROM test_cases tc
        JOIN test_case_embeddings tce ON tce.test_case_id = tc.id
        WHERE ${whereClause}
      ) sub
      ORDER BY sub.vector_score * 0.60 + sub.bm25_score * 0.25 + sub.tag_score * 0.15 DESC
      LIMIT $${limitIdx}
    `;

    try {
      return await this.dataSource.query<HybridRow[]>(sql, queryParams);
    } catch (err: any) {
      this.logger.error(`Hybrid search query failed: ${err.message}`);
      return [];
    }
  }

  // ── MMR reranking ───────────────────────────────────────────────────────────

  /**
   * Used by findSimilar: blends vectorScore with When+Then step bag Jaccard
   * so structurally different scenarios score lower even when semantically close.
   * displayedSimilarity = vectorScore × 0.5 + stepJaccard × 0.5
   */
  private rerankWithJaccard(
    queryEmbedding: number[],
    sourceActionHashes: string[],
    rows: HybridRow[],
    topK: number,
  ): SearchResult[] {
    if (!rows.length) return [];

    const candidates: MmrCandidate[] = rows.map((r) => ({
      id: r.id,
      embedding: parseVectorString(r.embedding_str),
      hybridScore: parseFloat(r.vector_score as any) * 0.6 +
        parseFloat(r.bm25_score as any) * 0.25 +
        parseFloat(r.tag_score as any) * 0.15,
    }));

    const selectedIds = maximalMarginalRelevance(queryEmbedding, candidates, topK);
    const rowMap = new Map(rows.map((r) => [r.id, r]));

    return selectedIds
      .map((id) => rowMap.get(id))
      .filter((r): r is HybridRow => r != null)
      .map((r) => {
        const vScore = parseFloat(r.vector_score as any);
        const jaccard = bagJaccardSimilarity(sourceActionHashes, parseActionHashes(r.action_hashes));
        return {
          testCase: {
            id: r.id,
            refId: r.refId,
            title: r.title,
            projectId: r.projectId,
            folderId: r.folderId,
            status: r.status,
            priority: r.priority,
            similarity: vScore * 0.5 + jaccard * 0.5,
          },
          hybridScore:
            parseFloat(r.vector_score as any) * 0.6 +
            parseFloat(r.bm25_score as any) * 0.25 +
            parseFloat(r.tag_score as any) * 0.15,
          vectorScore: vScore,
          bm25Score: parseFloat(r.bm25_score as any),
          tagScore: parseFloat(r.tag_score as any),
        };
      });
  }

  private rerank(
    queryEmbedding: number[],
    rows: HybridRow[],
    topK: number,
  ): SearchResult[] {
    if (!rows.length) return [];

    const candidates: MmrCandidate[] = rows.map((r) => ({
      id: r.id,
      embedding: parseVectorString(r.embedding_str),
      hybridScore: parseFloat(r.vector_score as any) * 0.6 +
        parseFloat(r.bm25_score as any) * 0.25 +
        parseFloat(r.tag_score as any) * 0.15,
    }));

    const selectedIds = maximalMarginalRelevance(queryEmbedding, candidates, topK);

    // Map back to SearchResult in MMR order
    const rowMap = new Map(rows.map((r) => [r.id, r]));
    return selectedIds
      .map((id) => rowMap.get(id))
      .filter((r): r is HybridRow => r != null)
      .map((r) => ({
        testCase: {
          id: r.id,
          refId: r.refId,
          title: r.title,
          projectId: r.projectId,
          folderId: r.folderId,
          status: r.status,
          priority: r.priority,
          similarity: parseFloat(r.vector_score as any),
        },
        hybridScore:
          parseFloat(r.vector_score as any) * 0.6 +
          parseFloat(r.bm25_score as any) * 0.25 +
          parseFloat(r.tag_score as any) * 0.15,
        vectorScore: parseFloat(r.vector_score as any),
        bm25Score: parseFloat(r.bm25_score as any),
        tagScore: parseFloat(r.tag_score as any),
      }));
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Parse a pgvector string like "[0.1,0.2,0.3]" into a number array.
 */
function parseVectorString(s: string): number[] {
  try {
    return JSON.parse(s);
  } catch {
    return [];
  }
}

/**
 * Normalize action_hashes from pg raw query — may arrive as a JS string[]
 * (pg parsed) or as a PostgreSQL array literal string "{hash1,hash2,...}".
 */
function parseActionHashes(value: string[] | string | null | undefined): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  // PostgreSQL array literal: {hash1,hash2,...}
  return (value as string).replace(/^\{|\}$/g, '').split(',').filter(Boolean);
}
