import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CatalogCoverageAnalysisEvidence, CatalogCoverageAnalysisInput } from '../../public/coverage-analysis.types';

@Injectable()
export class GetCatalogCoverageAnalysisUseCase {
  constructor(private readonly source: DataSource) { }
  async execute(input: CatalogCoverageAnalysisInput): Promise<CatalogCoverageAnalysisEvidence> {
    const predicates = ['tc."projectId" = $1', 'tc."isEmbedded" = false', 'tc."deletedAt" IS NULL', `tc."status" = 'active'`];
    const params: unknown[] = [input.projectId];
    if (input.folderId) {
      params.push(input.folderId);
      predicates.push(`tc."folderId" = $${params.length}`);
    }
    if (input.tagIds?.length) {
      params.push(input.tagIds);
      predicates.push(`EXISTS (SELECT 1 FROM test_case_tags tct WHERE tct."testCaseId" = tc."id" AND tct."tagId" = ANY($${params.length}::int[]))`);
    }
    const where = predicates.join(' AND ');
    let population: CatalogCoverageAnalysisEvidence['population'];
    let references: CatalogCoverageAnalysisEvidence['references'] = [];
    // Preserve the independent query failure/fallback behavior of coverage analysis.
    try {
      population = await this.source.query(`SELECT tc."automationTestCoverage" AS category, COUNT(*)::int AS count
        FROM test_cases tc WHERE ${where} GROUP BY tc."automationTestCoverage"`, params);
    } catch { population = undefined; }
    try {
      references = await this.source.query(`SELECT tc."id", tc."refId", tc."title" FROM test_cases tc
        WHERE ${where} AND (tc."title" ILIKE $${params.length + 1} OR tc."content" ILIKE $${params.length + 1})
        ORDER BY tc."updatedAt" DESC LIMIT 10`, [...params, `%${input.query}%`]);
    } catch { references = []; }
    return { population, references };
  }
}
