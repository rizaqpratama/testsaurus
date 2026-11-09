import type { CoveragePipelineState, CoverageAnalysisTotals, CoverageGap } from './coverage-pipeline-annotation';
import { DataSource } from 'typeorm';
import { LlmModelCardsService } from '../../../llm-model-cards/llm-model-cards.service';
import { LlmChatModelFactory } from '../../../llm-model-cards/llm-chat-model.factory';
import { EmbeddingService } from '../../../embedding/embedding.service';
import { summarizeCoverage } from '../../../coverage-reporting/coverage-summary';

export interface CoveragePipelineServices {
  dataSource: DataSource;
  embeddingService: EmbeddingService;
  llmModelCards: LlmModelCardsService;
  llmFactory: LlmChatModelFactory;
}

export async function inferScopeNode(
  state: CoveragePipelineState,
  services: CoveragePipelineServices,
): Promise<Partial<CoveragePipelineState>> {
  const query = state.coverageQuery;

  const embeddingResults = await services.embeddingService.searchByText(state.projectId, query, 5);

  let folderIdFromEmbedding: number | undefined;
  if (embeddingResults.length > 0) {
    const bestMatch = embeddingResults[0];
    const fid = bestMatch.folderId ?? bestMatch.id;
    if (typeof fid === 'number' && Number.isFinite(fid)) {
      folderIdFromEmbedding = fid;
    }
  }

  if (!(await services.llmModelCards.isChatLlmAvailable())) {
    return { coverageScope: folderIdFromEmbedding ? { folderId: folderIdFromEmbedding } : undefined };
  }

  try {
    const resolved = await services.llmModelCards.resolveForChat(
      { id: state.projectId } as any,
      state.actorId,
    );
    const llm = resolved.useFallbackGemini
      ? services.llmFactory.createFallbackGemini({ reasoningEffort: 'medium' })
      : services.llmFactory.createChatModel(resolved.card!, state.actorId, { reasoningEffort: 'medium' });

    const folderContext = embeddingResults.length > 0
      ? `\nTop embedding matches: ${embeddingResults.slice(0, 3).map((r) => `"${r.title}" (id=${r.id}, folderId=${r.folderId ?? 'n/a'})`).join(', ')}`
      : '';

    const prompt = [
      `Classify the following user question about test coverage into a scope.`,
      `Respond with ONLY a JSON object: {"scope": "project"|"folder", "folderId": number|null, "reason": string}`,
      `If the question is about a specific feature, module, or area that maps to a folder, set scope to "folder" and provide the folderId.`,
      `If the question is general or project-wide, set scope to "project" and folderId to null.`,
      ``,
      `User question: "${query}"`,
      folderContext,
    ].filter(Boolean).join('\n');

    const response = await llm.invoke(prompt, { callbacks: [] });
    const raw = typeof response.content === 'string' ? response.content : JSON.stringify(response.content);
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleaned);

    if (parsed.scope === 'folder' && typeof parsed.folderId === 'number') {
      return { coverageScope: { folderId: parsed.folderId } };
    }
    if (folderIdFromEmbedding) {
      return { coverageScope: { folderId: folderIdFromEmbedding } };
    }
    return { coverageScope: undefined };
  } catch {
    return { coverageScope: folderIdFromEmbedding ? { folderId: folderIdFromEmbedding } : undefined };
  }
}

export async function fetchCoverageNode(
  state: CoveragePipelineState,
  services: CoveragePipelineServices,
): Promise<Partial<CoveragePipelineState>> {
  const { coverageScope, projectId } = state;

  const baseWhere: string[] = ['tc."projectId" = $1', 'tc."isEmbedded" = false', 'tc."deletedAt" IS NULL', `tc."status" = 'active'`];
  const params: unknown[] = [projectId];

  if (coverageScope?.folderId) {
    params.push(coverageScope.folderId);
    baseWhere.push(`tc."folderId" = $${params.length}`);
  }

  if (coverageScope?.tagIds?.length) {
    params.push(coverageScope.tagIds);
    baseWhere.push(
      `EXISTS (SELECT 1 FROM test_case_tags tct WHERE tct."testCaseId" = tc."id" AND tct."tagId" = ANY($${params.length}::int[]))`,
    );
  }

  const whereSql = baseWhere.join(' AND ');

  let totals: CoverageAnalysisTotals | undefined;
  try {
    const rows = await services.dataSource.query(
      `SELECT tc."automationTestCoverage" AS category, COUNT(*)::int AS count
       FROM test_cases tc WHERE ${whereSql}
       GROUP BY tc."automationTestCoverage"`,
      params,
    );
    const summary = summarizeCoverage(rows);
    totals = {
      active: summary.eligibleCount,
      covered: summary.autoCount,
      uncovered: summary.eligibleCount - summary.autoCount,
      coveragePercent: summary.coveragePercent === null ? null : Number(summary.coveragePercent),
    };
  } catch {
    totals = undefined;
  }

  let refs: { id: number; refId: string; title: string }[] = [];
  try {
    const queryParam = `%${state.coverageQuery}%`;
    refs = await services.dataSource.query(
      `SELECT tc."id", tc."refId", tc."title"
        FROM test_cases tc
        WHERE ${whereSql}
          AND (tc."title" ILIKE $${params.length + 1} OR tc."content" ILIKE $${params.length + 1})
        ORDER BY tc."updatedAt" DESC
        LIMIT 10`,
      [...params, queryParam],
    );
  } catch {
    refs = [];
  }

  const gaps: CoverageGap[] = totals && totals.active > 0 ? [
    {
      type: 'coverage',
      label: 'Uncovered active test cases',
      count: totals.uncovered,
      recommendation: totals.uncovered > 0
        ? 'Prioritize automating high-value manual, modified, or stale cases.'
        : 'Coverage target met for current active scope.',
    },
  ] : [];

  return {
    coverageTotals: totals,
    coverageGaps: gaps,
    references: refs.map((r: any) => ({
      id: Number(r.id),
      refId: String(r.refId ?? `TC-${r.id}`),
      title: String(r.title ?? ''),
    })),
  };
}

export async function summarizeCoverageNode(
  state: CoveragePipelineState,
  services: CoveragePipelineServices,
): Promise<Partial<CoveragePipelineState>> {
  if (!state.coverageTotals) {
    return { coverageSummary: 'No coverage data available.' };
  }

  if (state.coverageTotals.coveragePercent === null) {
    return { coverageSummary: 'No eligible active, non-embedded test cases in this scope.' };
  }

  if (!(await services.llmModelCards.isChatLlmAvailable())) {
    const t = state.coverageTotals;
    const summary = `Coverage: ${t.coveragePercent}% (${t.covered}/${t.active}). ${t.uncovered} uncovered cases.`;
    return { coverageSummary: summary };
  }

  try {
    const resolved = await services.llmModelCards.resolveForChat(
      { id: state.projectId } as any,
      state.actorId,
    );
    const llm = resolved.useFallbackGemini
      ? services.llmFactory.createFallbackGemini({ reasoningEffort: 'medium' })
      : services.llmFactory.createChatModel(resolved.card!, state.actorId, { reasoningEffort: 'medium' });

    const prompt = [
      `Summarize the following test coverage analysis for a QA team in 2-3 concise sentences.`,
      `Coverage: ${state.coverageTotals.coveragePercent}% (${state.coverageTotals.covered}/${state.coverageTotals.active})`,
      `Uncovered: ${state.coverageTotals.uncovered} test cases`,
      `Gaps: ${state.coverageGaps.map((g) => `${g.label}: ${g.count}`).join(', ')}`,
      state.coverageQuery ? `User's question: "${state.coverageQuery}"` : '',
      `Focus on actionable recommendations.`,
    ].filter(Boolean).join('\n');

    const response = await llm.invoke(prompt, { callbacks: [] });
    const text = typeof response.content === 'string' ? response.content : JSON.stringify(response.content);
    return { coverageSummary: text.trim() };
  } catch {
    const t = state.coverageTotals;
    return { coverageSummary: `Coverage: ${t.coveragePercent}% (${t.covered}/${t.active}). ${t.uncovered} uncovered cases.` };
  }
}