/**
 * SQL construction for test case keyword search.
 *
 * Kept out of the service because it is the one part worth reading on its own:
 * the ranking query deliberately joins no collections, so `tc.tags` can be
 * hydrated afterwards without the filter predicate truncating it (see
 * TestCasesService.search).
 *
 * Every camelCase identifier below is double-quoted. Postgres folds unquoted
 * identifiers to lower case, which is what silently broke the metadata filter
 * (`m0.testCaseId` → `m0.testcaseid` → "column does not exist").
 */

import type { TestCaseMatch, TestCaseMatchField } from '@testsaurus/shared';
import {
  TEST_CASE_STATUSES,
  TEST_CASE_PRIORITIES,
  TEST_CASE_AUTOMATION_COVERAGES,
} from '@testsaurus/shared';

export type MatchField = TestCaseMatchField;
export type SearchMatch = TestCaseMatch;

/** The sortable fields a caller may name. Anything else falls back to default order. */
export const TEST_CASE_SORT_FIELDS = ['sequence', 'title', 'status', 'priority', 'coverage'] as const;
export type TestCaseSortField = (typeof TEST_CASE_SORT_FIELDS)[number];
export const TEST_CASE_SORT_DIRS = ['asc', 'desc'] as const;
export type TestCaseSortDir = (typeof TEST_CASE_SORT_DIRS)[number];

/**
 * Ranks an enum column by its domain order rather than alphabetically —
 * priority sorts low→critical, not critical/high/low/medium. The interpolated
 * values come from the shared const arrays, never from user input.
 */
function rankCase(column: string, order: readonly string[]): string {
  const whens = order.map((value, i) => `WHEN '${value}' THEN ${i}`).join(' ');
  return `CASE ${column} ${whens} ELSE ${order.length} END`;
}

/**
 * The ORDER BY for a listing.
 *
 * An explicit `sortBy` always wins, relevance included — the caller asked for
 * it. Without one, a query orders by relevance and a plain listing keeps the
 * legacy `updatedAt DESC`, so callers that never send a sort (MCP, older
 * clients) see no change. Every branch ends in an `id` tiebreak: `sequence` has
 * no unique constraint, so equal values need a stable order.
 */
function buildOrderBy(sortBy: TestCaseSortField | undefined, sortDir: TestCaseSortDir | undefined): string {
  // Whitelist-mapped — `dir` is a literal, never caller text.
  const dir = sortDir === 'desc' ? 'DESC' : 'ASC';
  switch (sortBy) {
    case 'sequence':
      return `tc."sequence" ${dir}, tc."id" ASC`;
    case 'title':
      return `LOWER(tc."title") ${dir}, tc."id" ASC`;
    case 'status':
      return `${rankCase('tc."status"', TEST_CASE_STATUSES)} ${dir}, tc."id" ASC`;
    case 'priority':
      return `${rankCase('tc."priority"', TEST_CASE_PRIORITIES)} ${dir}, tc."id" ASC`;
    case 'coverage':
      return `${rankCase('tc."automationTestCoverage"', TEST_CASE_AUTOMATION_COVERAGES)} ${dir}, tc."id" ASC`;
    default:
      return `score DESC, tc."updatedAt" DESC, tc."id" DESC`;
  }
}

/**
 * Relevance weights. A substring hit always outranks a fuzzy one: the fuzzy
 * terms are `word_similarity` (0..1) scaled below CONTENT_SUBSTRING, so a real
 * substring match in the weakest field still beats a perfect fuzzy match.
 */
const TITLE_SUBSTRING = 1.0;
const TAG_SUBSTRING = 0.9;
const REF_SUBSTRING = 0.85;
const FOLDER_SUBSTRING = 0.6;
const CONTENT_SUBSTRING = 0.5;
const TITLE_FUZZY_WEIGHT = 0.45;
const TAG_FUZZY_WEIGHT = 0.4;
const REF_FUZZY_WEIGHT = 0.4;

/** Minimum word_similarity for a fuzzy hit to count. Tuned for ~1-2 typos. */
export const FUZZY_THRESHOLD = 0.4;

/** Characters of context either side of a content match. */
export const SNIPPET_PADDING = 60;

export interface SearchSqlParams {
  q?: string;
  tcRef?: string;
  projectId?: number;
  folderId?: number;
  /** Multi-valued: a case matches if its value is any of these. Empty means no filter. */
  status?: string[];
  priority?: string[];
  automationTestCoverage?: string[];
  tags?: string[];
  metadata?: { key: string; value: string }[];
  isEmbedded?: boolean;
  memberProjectIds?: number[];
  sortBy?: TestCaseSortField;
  sortDir?: TestCaseSortDir;
}

/** Collects bind parameters so the SQL can use $1..$n without manual counting. */
class Binder {
  readonly values: unknown[] = [];
  bind(value: unknown): string {
    this.values.push(value);
    return `$${this.values.length}`;
  }
}

export interface BuiltSearchSql {
  countSql: string;
  /** Expects `[...params, limit, offset]`. */
  pageSql: string;
  params: unknown[];
}

/**
 * Empty groups never narrow. Collection filters use EXISTS so counts and pages
 * stay one row per case and later hydration still returns every attached tag.
 */
export function buildTestCaseFilterPredicates(
  input: Pick<SearchSqlParams, 'status' | 'priority' | 'automationTestCoverage' | 'tags' | 'metadata'>,
  bind: (value: unknown) => string,
): string[] {
  const where: string[] = [];
  if (input.status?.length) where.push(`tc."status" = ANY(${bind(input.status)}::text[])`);
  if (input.priority?.length) where.push(`tc."priority" = ANY(${bind(input.priority)}::text[])`);
  if (input.automationTestCoverage?.length) {
    where.push(`tc."automationTestCoverage" = ANY(${bind(input.automationTestCoverage)}::text[])`);
  }
  if (input.tags?.length) {
    where.push(`EXISTS (
      SELECT 1 FROM "test_case_tags" ftct
      JOIN "tags" ft ON ft."id" = ftct."tagId"
      WHERE ftct."testCaseId" = tc."id"
        AND LOWER(ft."name") = ANY(${bind(input.tags.map((t) => t.toLowerCase()))}::text[])
    )`);
  }
  for (const m of input.metadata ?? []) {
    where.push(`EXISTS (
      SELECT 1 FROM "test_case_metadata" fm
      WHERE fm."testCaseId" = tc."id"
        AND fm."key" = ${bind(m.key)}
        AND fm."value" ILIKE ${bind(`%${m.value}%`)}
    )`);
  }
  return where;
}

export function buildSearchSql(input: SearchSqlParams): BuiltSearchSql {
  const b = new Binder();
  const q = input.q?.trim();
  const where: string[] = [`tc."deletedAt" IS NULL`];

  if (input.projectId !== undefined) {
    where.push(`tc."projectId" = ${b.bind(input.projectId)}`);
  }
  if (input.memberProjectIds) {
    // An empty membership list is handled by the caller (short-circuits to []).
    where.push(`tc."projectId" = ANY(${b.bind(input.memberProjectIds)}::int[])`);
  }
  if (input.tcRef) where.push(`tc."refId" = ${b.bind(input.tcRef)}`);
  if (input.folderId !== undefined) where.push(`tc."folderId" = ${b.bind(input.folderId)}`);
  if (input.isEmbedded !== undefined) where.push(`tc."isEmbedded" = ${b.bind(input.isEmbedded)}`);
  where.push(...buildTestCaseFilterPredicates(input, (value) => b.bind(value)));

  // ── Match clause and score ────────────────────────────────────────────────
  let scoreExpr = '0::float';
  let likeParam: string | null = null;
  let tagLateral = `
    LEFT JOIN LATERAL (
      SELECT
        ARRAY[]::text[] AS matched_names,
        0::float        AS tag_sim
    ) tg ON TRUE`;

  if (q) {
    const like = b.bind(`%${q}%`);
    likeParam = like;
    const term = b.bind(q);
    const threshold = b.bind(FUZZY_THRESHOLD);

    tagLateral = `
    LEFT JOIN LATERAL (
      SELECT
        COALESCE(ARRAY_AGG(t."name") FILTER (WHERE t."name" ILIKE ${like}), ARRAY[]::text[]) AS matched_names,
        COALESCE(MAX(word_similarity(${term}, t."name")), 0) AS tag_sim
      FROM "test_case_tags" tct
      JOIN "tags" t ON t."id" = tct."tagId"
      WHERE tct."testCaseId" = tc."id"
    ) tg ON TRUE`;

    where.push(`(
      tc."title" ILIKE ${like}
      OR tc."content" ILIKE ${like}
      OR tc."refId" ILIKE ${like}
      OR f."name" ILIKE ${like}
      OR CARDINALITY(tg.matched_names) > 0
      OR word_similarity(${term}, tc."title") >= ${threshold}
      OR word_similarity(${term}, COALESCE(tc."refId", '')) >= ${threshold}
      OR tg.tag_sim >= ${threshold}
    )`);

    scoreExpr = `GREATEST(
      CASE WHEN tc."title"   ILIKE ${like} THEN ${TITLE_SUBSTRING}   ELSE 0 END,
      CASE WHEN CARDINALITY(tg.matched_names) > 0 THEN ${TAG_SUBSTRING} ELSE 0 END,
      CASE WHEN tc."refId"   ILIKE ${like} THEN ${REF_SUBSTRING}     ELSE 0 END,
      CASE WHEN f."name"     ILIKE ${like} THEN ${FOLDER_SUBSTRING}  ELSE 0 END,
      CASE WHEN tc."content" ILIKE ${like} THEN ${CONTENT_SUBSTRING} ELSE 0 END,
      word_similarity(${term}, tc."title") * ${TITLE_FUZZY_WEIGHT},
      word_similarity(${term}, COALESCE(tc."refId", '')) * ${REF_FUZZY_WEIGHT},
      tg.tag_sim * ${TAG_FUZZY_WEIGHT}
    )`;
  }

  const from = `
    FROM "test_cases" tc
    LEFT JOIN "folders" f ON f."id" = tc."folderId"
    ${tagLateral}`;

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const countSql = `SELECT COUNT(*)::int AS total ${from} ${whereSql}`;

  const selectFields = likeParam
    ? `
      (tc."title"   ILIKE ${likeParam}) AS m_title,
      (tc."content" ILIKE ${likeParam}) AS m_content,
      (tc."refId"   ILIKE ${likeParam}) AS m_ref,
      (f."name"     ILIKE ${likeParam}) AS m_folder,
      tg.matched_names AS matched_tags,`
    : `
      false AS m_title,
      false AS m_content,
      false AS m_ref,
      false AS m_folder,
      ARRAY[]::text[] AS matched_tags,`;

  const pageSql = `
    SELECT
      tc."id" AS id,${selectFields}
      ${scoreExpr} AS score
    ${from}
    ${whereSql}
    ORDER BY ${buildOrderBy(input.sortBy, input.sortDir)}
    LIMIT $${b.values.length + 1} OFFSET $${b.values.length + 2}`;

  return { countSql, pageSql, params: b.values };
}

/**
 * Builds a short excerpt of `content` around the first case-insensitive hit.
 * Returns undefined when the query does not appear literally (a fuzzy-only
 * match has no exact position to centre on).
 */
export function buildSnippet(content: string | null | undefined, q: string): string | undefined {
  if (!content || !q) return undefined;
  const idx = content.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return undefined;

  const start = Math.max(0, idx - SNIPPET_PADDING);
  const end = Math.min(content.length, idx + q.length + SNIPPET_PADDING);
  const slice = content.slice(start, end).replace(/\s+/g, ' ').trim();

  return `${start > 0 ? '…' : ''}${slice}${end < content.length ? '…' : ''}`;
}
