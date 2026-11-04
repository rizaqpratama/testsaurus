import { DataSource } from 'typeorm';
type HybridRow = Record<string, any>;
/** Frozen from semantic-search.service.ts at cc64c7f; disposable PostgreSQL migration parity only. */
export async function legacyHybridQuery(source: DataSource, params: any): Promise<HybridRow[]> {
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
  const conditions: string[] = [`tc."isEmbedded" = false`];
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
    return await source.query<HybridRow[]>(sql, queryParams);
  } catch (err: any) {
    console.error(`Hybrid search query failed: ${err.message}`);
    return [];
  }
}
