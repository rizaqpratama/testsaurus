import { Inject, Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../platform/public/database-transaction-scopes';
import { CatalogSearchFacade } from '../test-management/public/catalog-search.facade';
import { MAX_CATALOG_SEARCH_PAGE_SIZE } from '../test-management/public/catalog-search.types';
import { EmbeddingService, SimilarTestCase } from './embedding.service';
import { bagJaccardSimilarity, parseGherkin } from './gherkin-parser';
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
  hybrid_score: number;
}

@Injectable()
export class SemanticSearchService {
  private readonly logger = new Logger(SemanticSearchService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly embeddingService: EmbeddingService,
    private readonly catalog: CatalogSearchFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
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

    const sourceRows = await this.readSnapshot(async () => {
      const input = await this.catalog.embeddingInput(testCaseId, this.transactions.current());
      const vectors = await this.dataSource.query<Array<{ embedding_str: string }>>(
        'SELECT embedding::text AS embedding_str FROM test_case_embeddings WHERE test_case_id = $1', [testCaseId]);
      if (!input || !vectors.length) return [];
      return [{ embedding_str: vectors[0].embedding_str, title: input.title, content: input.content,
        tag_names: input.tagNames, action_hashes: input.actionHashes }];
    });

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

    return this.catalog.duplicates(fingerprint, projectId, excludeId);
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
    const { queryEmbedding, queryText, queryTags, tagsAsFilter, weights, projectId,
      status, priority, automationTestCoverage, folderId, metadata, excludeId, limit } = params;
    const vectorLiteral = `[${queryEmbedding.join(',')}]`;
    const scoreExpr =
      `sub.vector_score * ${weights.vector} + sub.bm25_score * ${weights.bm25}` +
      (weights.tag > 0 ? ` + sub.tag_score * ${weights.tag}` : '');
    try {
      return await this.readSnapshot(async () => {
        let best: HybridRow[] = [];
        let afterId: number | undefined;
        while (true) {
          const candidates = await this.catalog.semanticCandidates({
            queryText, queryTags, tagsAsFilter,
            scoreTagOverlap: weights.tag > 0, projectId, status, priority, automationTestCoverage,
            folderId, metadata, excludeId
          }, this.transactions.current(), { afterId, size: MAX_CATALOG_SEARCH_PAGE_SIZE });
          const rows = await this.dataSource.query<HybridRow[]>(`SELECT sub.id, sub."refId", sub.title,
          sub."projectId", sub."folderId", sub.status, sub.priority, sub.embedding_str,
          sub.vector_score, sub.bm25_score, sub.tag_score, sub.action_hashes,
          ${scoreExpr} AS hybrid_score
          FROM (SELECT tc.id, tc."refId", tc.title, tc."projectId", tc."folderId", tc.status, tc.priority,
            tce.embedding::text AS embedding_str, tc."actionHashes" AS action_hashes,
            (1 - (tce.embedding <=> $1::vector)) AS vector_score,
            tc."textScore" AS bm25_score, tc."tagScore" AS tag_score
            FROM jsonb_to_recordset($2::jsonb) AS tc(id int, "refId" text, title text,
              "projectId" int, "folderId" int, status text, priority text, "actionHashes" text[],
              "textScore" real, "tagScore" double precision)
            JOIN test_case_embeddings tce ON tce.test_case_id = tc.id) sub
          ORDER BY ${scoreExpr} DESC LIMIT $3`, [vectorLiteral, JSON.stringify(candidates), limit]);
          best = [...best, ...rows].sort((a, b) => Number(b.hybrid_score) - Number(a.hybrid_score)).slice(0, limit);
          if (candidates.length < MAX_CATALOG_SEARCH_PAGE_SIZE) break;
          const next = candidates[candidates.length - 1].id;
          if (afterId !== undefined && next <= afterId) throw new Error('Catalog candidate cursor did not advance');
          afterId = next;
        }
        return best;
      });
    } catch (err: any) {
      this.logger.error(`Hybrid search query failed: ${err.message}`);
      return [];
    }
  }

  private async readSnapshot<T>(read: () => Promise<T>): Promise<T> {
    const scope = this.transactions.current();
    if (scope) return this.transactions.within(scope, read);
    return this.dataSource.transaction('REPEATABLE READ', () => {
      const current = this.transactions.current();
      if (!current) throw new Error('Semantic projection read requires an active transaction scope');
      return this.transactions.within(current, read);
    });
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
