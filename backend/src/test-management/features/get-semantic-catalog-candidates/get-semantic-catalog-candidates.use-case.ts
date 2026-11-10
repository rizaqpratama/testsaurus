import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogSemanticCandidate, CatalogSemanticSelection, MAX_CATALOG_SEARCH_PAGE_SIZE } from '../../public/catalog-search.types';

@Injectable()
export class GetSemanticCatalogCandidatesUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes) { }
  async execute(input: { selection: CatalogSemanticSelection; page?: { afterId?: number; size: number }; scope?: DatabaseTransactionScope }): Promise<CatalogSemanticCandidate[]> {
    const size = input.page?.size ?? MAX_CATALOG_SEARCH_PAGE_SIZE;
    if (!Number.isInteger(size) || size < 1 || size > MAX_CATALOG_SEARCH_PAGE_SIZE) throw new RangeError('Catalog candidate page size must be between 1 and 1000');
    return this.transactions.within(input.scope, async () => {
      const { queryText, queryTags, tagsAsFilter, scoreTagOverlap, includeDeprecated, projectId,
        status, priority, automationTestCoverage, folderId, metadata, excludeId } = input.selection;
      const safeQueryText = queryText.trim() || ' ';
      // Lowercased at bind time so both the filter and the Jaccard term can
      // compare against LOWER(tags.name) without re-lowering per row.
      const tagsParam = queryTags.map((t) => t.toLowerCase());

      // Build dynamic WHERE conditions. Deprecated cases are hidden by default,
      // but an explicit status filter replaces that default rather than being
      // silently ANDed with it — otherwise selecting "deprecated" would be a
      // visible control that can never match anything.
      const conditions: string[] = [`tc."isEmbedded" = false`, `tc."deletedAt" IS NULL`];
      if (!status?.length && !includeDeprecated) {
        conditions.push(`tc.status != 'deprecated'`);
      }
      const queryParams: unknown[] = [safeQueryText];
      let paramIdx = 2;

      // Bound only when something actually references it. Postgres rejects a bind
      // that supplies more parameters than the statement uses, so an unconditional
      // tags param would break every tagless search.
      let tagsIdx: number | null = null;
      if (tagsParam.length && (tagsAsFilter || scoreTagOverlap)) {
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
      if (input.page?.afterId !== undefined) {
        conditions.push(`tc.id > $${paramIdx++}`);
        queryParams.push(input.page.afterId);
      }
      queryParams.push(size);
      const limitIndex = paramIdx;

      const tagScoreExpr =
        scoreTagOverlap && tagsIdx !== null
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

      return this.source.query<CatalogSemanticCandidate[]>(`SELECT
        tc.id, tc."refId", tc.title, tc."projectId", tc."folderId", tc.status, tc.priority,
        tc.action_hashes AS "actionHashes",
        COALESCE(ts_rank(tc.search_vector, plainto_tsquery('english', $1)), 0) AS "textScore",
        ${tagScoreExpr} AS "tagScore"
        FROM test_cases tc WHERE ${conditions.join(' AND ')} ORDER BY tc.id ASC LIMIT $${limitIndex}`, queryParams);

    });
  }
}
