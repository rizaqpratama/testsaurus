import type { CoveragePipelineState } from './coverage-pipeline-annotation';
import { fetchCoverageNode, summarizeCoverageNode } from './coverage-pipeline-nodes';

const state = { projectId: 4, actorId: 1, coverageQuery: 'Recovery', coverageGaps: [], references: [] } as CoveragePipelineState;

describe('AI coverage definition', () => {
  it('uses the same auto-only numerator and non-automated denominator as the overview', async () => {
    const analysisEvidence = vi.fn().mockResolvedValue({ population: [
      { category: 'auto', count: 40 }, { category: 'stale', count: 84 }, { category: 'manual', count: 1 },
      { category: 'modified', count: 5 },
    ], references: [] });
    const result = await fetchCoverageNode({ ...state, coverageScope: { tagIds: [2] } }, { catalog: { analysisEvidence } } as any);
    expect(result.coverageTotals).toEqual({ active: 130, covered: 40, uncovered: 90, coveragePercent: 30.7692 });
    expect(analysisEvidence).toHaveBeenCalledWith({ projectId: 4, query: 'Recovery', folderId: undefined, tagIds: [2] });
  });

  it('keeps an empty population unavailable rather than reporting zero coverage', async () => {
    const analysisEvidence = vi.fn().mockResolvedValue({ population: [], references: [] });
    const result = await fetchCoverageNode(state, { catalog: { analysisEvidence } } as any);
    expect(result.coverageTotals?.coveragePercent).toBeNull();
    expect(result.coverageGaps).toEqual([]);
    expect(await summarizeCoverageNode({ ...state, ...result }, {} as any)).toEqual({
      coverageSummary: 'No eligible active, non-embedded test cases in this scope.',
    });
  });

  it('does not turn a source failure into a zero-coverage claim', async () => {
    const analysisEvidence = vi.fn().mockResolvedValue({ population: undefined, references: [] });
    const result = await fetchCoverageNode(state, { catalog: { analysisEvidence } } as any);
    expect(result.coverageTotals).toBeUndefined();
    expect(result.coverageGaps).toEqual([]);
    expect(await summarizeCoverageNode({ ...state, ...result }, {} as any)).toEqual({ coverageSummary: 'No coverage data available.' });
  });
});
