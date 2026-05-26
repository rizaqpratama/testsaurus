import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { WorkflowExecutionContext } from '../workflow-execution-context';
import { WorkflowHandler } from '../workflow-handler.interface';

@Injectable()
export class CoverageAnalysisWorkflowHandler implements WorkflowHandler<Record<string, unknown>, Record<string, unknown>> {
  readonly type = 'coverage_analysis' as const;

  constructor(private readonly dataSource: DataSource) {}

  async execute(ctx: WorkflowExecutionContext<Record<string, unknown>>): Promise<Record<string, unknown>> {
    const input = ctx.input;
    const startedAt = Date.now();
    const scope = String(input.scope ?? 'project');
    const query = String(input.query ?? '');
    const folderId = typeof input.folderId === 'number' ? input.folderId : null;
    const tagIds = Array.isArray(input.tagIds) ? input.tagIds.filter((v): v is number => typeof v === 'number') : [];

    const baseWhere: string[] = ['tc."projectId" = $1', 'tc."isEmbedded" = false', `tc."status" = 'active'`];
    const params: unknown[] = [ctx.projectId];
    if (scope === 'folder' && folderId) {
      params.push(folderId);
      baseWhere.push(`tc."folderId" = $${params.length}`);
    }
    if (scope === 'tag' && tagIds.length > 0) {
      params.push(tagIds);
      baseWhere.push(
        `EXISTS (
          SELECT 1 FROM test_case_tags_tag tct
          WHERE tct."testCaseId" = tc."id"
            AND tct."tagId" = ANY($${params.length}::int[])
        )`,
      );
    }
    const whereSql = baseWhere.join(' AND ');

    const [totals] = await this.dataSource.query(
      `SELECT
        COUNT(*)::int AS active,
        COUNT(*) FILTER (WHERE tc."automationTestCoverage" IN ('auto', 'modified'))::int AS covered
      FROM test_cases tc
      WHERE ${whereSql}`,
      params,
    );
    const active = Number(totals?.active ?? 0);
    const covered = Number(totals?.covered ?? 0);
    const uncovered = Math.max(0, active - covered);
    const coveragePercent = active > 0 ? Number(((covered / active) * 100).toFixed(2)) : 0;

    const refs = await this.dataSource.query(
      `SELECT tc."id", tc."refId", tc."title"
        FROM test_cases tc
        WHERE ${whereSql}
          AND (tc."title" ILIKE $${params.length + 1} OR tc."content" ILIKE $${params.length + 1})
        ORDER BY tc."updatedAt" DESC
        LIMIT 10`,
      [...params, `%${query}%`],
    );

    const output = {
      summary: `Coverage for ${scope} scope is ${coveragePercent}% (${covered}/${active})`,
      totals: { active, covered, uncovered, coveragePercent },
      gaps: [
        {
          type: 'coverage',
          label: 'Uncovered active test cases',
          count: uncovered,
          recommendation: uncovered > 0
            ? 'Prioritize converting high-value manual cases to automated/modified coverage.'
            : 'Coverage target met for current active scope.',
        },
      ],
      references: (refs ?? []).map((r: any) => ({
        id: Number(r.id),
        refId: String(r.refId ?? `TC-${r.id}`),
        title: String(r.title ?? ''),
      })),
    };

    await ctx.persistNodeExecution({
      nodeKey: 'analyze',
      promptTemplateKey: 'knowledge',
      input,
      output,
      startedAt,
      outcome: 'completed',
    });

    return output;
  }
}

