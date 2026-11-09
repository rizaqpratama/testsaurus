import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { EmbeddingService, SimilarTestCase } from './embedding.service';
import { parseGherkin, generateFingerprint, bagJaccardSimilarity } from './gherkin-parser';
import { maximalMarginalRelevance, MmrCandidate } from './mmr';

// ── Public interfaces ─────────────────────────────────────────────────────────

export interface SearchOptions {
  query: string;
  projectId: number;
  /** Hard filter: a case must carry at least one of these tags (ANY semantics). */
  tags?: string[];
  /**
   * Multi-valued hard filters; empty or absent means no filter.
   *
   * Supplying `status` also lifts the default `!= 'deprecated'` exclusion, so a
   * caller that explicitly asks for deprecated cases gets them.
   */
  status?: string[];
  priority?: string[];
  automationTestCoverage?: string[];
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

/**
 * Ranking weights.
 *
 * `SEARCH` is used when tags are a hard filter: every surviving candidate
 * already carries a selected tag, so a tag-similarity term would only reward
 * cases for having *fewer* extra tags. Dropping it and renormalising keeps the
 * original 0.60 : 0.25 vector-to-BM25 ratio while making scores independent of
 * whether tags happen to be selected — with no tags the Jaccard term was 0 for
 * every row, so scores silently topped out at 0.85.
 *
 * `SIMILAR` keeps the tag term, which is genuinely informative when the query
 * is another test case rather than typed text.
 */
const WEIGHTS = {
  SEARCH: { vector: 0.7, bm25: 0.3, tag: 0 },
  SIMILAR: { vector: 0.6, bm25: 0.25, tag: 0.15 },
} as const;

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
   * Hybrid semantic search: vector (70%) + BM25 (30%), followed by MMR
   * reranking for diversity. Folder, metadata and tags are hard filters, so
   * the caller's chips narrow the result set rather than merely reordering it.
   */
  async search(options: SearchOptions): Promise<SearchResult[]> {
    if (!this.isEnabled) return [];

    const {
      query, projectId, tags = [], status, priority, automationTestCoverage,
      folderId, metadata, scope = 'project', topK = 10,
    } = options;

    const queryEmbedding = await this.embeddingService.generateEmbedding(
      query,
      'RETRIEVAL_QUERY',
    );
    if (!queryEmbedding) return [];

    const candidates = await this.runHybridQuery({
      queryEmbedding,
      queryText: query,
      queryTags: tags,
      tagsAsFilter: true,
      weights: WEIGHTS.SEARCH,
      projectId: scope === 'all' ? null : projectId,
      status,
      priority,
      automationTestCoverage,
      folderId: folderId ?? null,
      metadata,
      excludeId: null,
      // The pool must exceed topK or MMR has nothing to choose between, and
      // callers may ask for up to 50.
      limit: Math.max(20, topK * 2),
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
      // The source TC's own tags are a similarity signal here, not a filter —
      // narrowing to them would hide related cases that are tagged differently.
      queryTags: tagNames,
      tagsAsFilter: false,
      weights: WEIGHTS.SIMILAR,
      projectId,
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
        AND "deletedAt" IS NULL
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
    /** True narrows to cases carrying a query tag; false scores tag overlap instead. */
    tagsAsFilter: boolean;
    weights: { vector: number; bm25: number; tag: number };
    projectId: number | null;
    status?: string[];
    priority?: string[];
    automationTestCoverage?: string[];
    folderId: number | null;
    metadata?: { key: string; value: string }[];
    excludeId: number | null;
    limit: number;
  }): Promise<HybridRow[]> {
    const {
      queryEmbedding, queryText, queryTags, tagsAsFilter, weights,
      projectId, status, priority, automationTestCoverage, folderId, metadata, excludeId, limit,
    } = params;

    const vectorLiteral = `[${queryEmbedding.join(',')}]`;
    const safeQueryText = queryText.trim() || ' ';
    // Lowercased at bind time so both the filter and the Jaccard term can
    // compare against LOWER(tags.name) without re-lowering per row.
    const tagsParam = queryTags.map((t) => t.toLowerCase());

    // Build dynamic WHERE conditions. Deprecated cases are hidden by default,
    // but an explicit status filter replaces that default rather than being
    // silently ANDed with it — otherwise selecting "deprecated" would be a
    // visible control that can never match anything.
    const conditions: string[] = [`tc."isEmbedded" = false`, `tc."deletedAt" IS NULL`];
    if (!status?.length) {
      conditions.push(`tc.status != 'deprecated'`);
    }
    const queryParams: any[] = [vectorLiteral, safeQueryText];
    let paramIdx = 3;

    // Bound only when something actually references it. Postgres rejects a bind
    // that supplies more parameters than the statement uses, so an unconditional
    // tags param would break every tagless search.
    let tagsIdx: number | null = null;
    if (tagsParam.length && (tagsAsFilter || weights.tag > 0)) {
      tagsIdx = paramIdx++;
      queryParams.push(tagsParam);
    }

    if (projectId != null) {
      conditions.push(`tc."projectId" = $${paramIdx++}`);
      queryParams.push(projectId);
    }
    // `= ANY(...)` so several values can be selected; an empty array means no
    // filter and must never reach the query, or it would match nothing.
    if (status?.length) {
      conditions.push(`tc.status = ANY($${paramIdx++}::text[])`);
      queryParams.push(status);
    }
    if (priority?.length) {
      conditions.push(`tc.priority = ANY($${paramIdx++}::text[])`);
      queryParams.push(priority);
    }
    if (automationTestCoverage?.length) {
      conditions.push(`tc."automationTestCoverage" = ANY($${paramIdx++}::text[])`);
      queryParams.push(automationTestCoverage);
    }
    if (folderId != null) {
      conditions.push(`tc."folderId" = $${paramIdx++}`);
      queryParams.push(folderId);
    }
    if (excludeId != null) {
      conditions.push(`tc.id != $${paramIdx++}`);
      queryParams.push(excludeId);
    }
    // ANY semantics, mirroring the keyword search predicate in
    // test-case-search.sql.ts, so a tag chip narrows the same way in both modes.
    if (tagsAsFilter && tagsIdx !== null) {
      conditions.push(`EXISTS (
        SELECT 1 FROM "test_case_tags" ftct
        JOIN "tags" ft ON ft."id" = ftct."tagId"
        WHERE ftct."testCaseId" = tc."id"
          AND LOWER(ft."name") = ANY($${tagsIdx}::text[])
      )`);
    }
    // Applied here rather than post-filtering the ranked candidates: only the
    // small candidate pool survives to the reranker, so filtering afterwards
    // would usually return nothing.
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

    // Built once and reused by both the projection and the ORDER BY, which
    // previously repeated the literal expression and could drift apart.
    const scoreExpr =
      `sub.vector_score * ${weights.vector} + sub.bm25_score * ${weights.bm25}` +
      (weights.tag > 0 ? ` + sub.tag_score * ${weights.tag}` : '');

    // Two correlated INTERSECT/UNION subqueries per candidate row — skipped
    // entirely when the term carries no weight. The column stays so HybridRow
    // and SearchResult keep one shape.
    const tagScoreExpr =
      weights.tag > 0 && tagsIdx !== null
        ? `COALESCE(
            (
              SELECT COUNT(*)::float
              FROM (
                SELECT LOWER(t2.name) AS name
                FROM tags t2
                JOIN test_case_tags tct2 ON tct2."tagId" = t2.id
                WHERE tct2."testCaseId" = tc.id
                INTERSECT
                SELECT unnest($${tagsIdx}::text[])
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
                  SELECT unnest($${tagsIdx}::text[])
                ) union_q
              )::float,
              0
            ),
            0
          )`
        : `0::float`;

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
        ${scoreExpr} AS hybrid_score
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
          ${tagScoreExpr} AS tag_score
        FROM test_cases tc
        JOIN test_case_embeddings tce ON tce.test_case_id = tc.id
        WHERE ${whereClause}
      ) sub
      ORDER BY ${scoreExpr} DESC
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
