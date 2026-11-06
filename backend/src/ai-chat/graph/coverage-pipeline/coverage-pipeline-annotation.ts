import { Annotation } from '@langchain/langgraph';
import type { MessageReference } from '../../../intelligence/domain/ai-chat-message.entity';

export interface CoverageAnalysisTotals {
  active: number;
  covered: number;
  uncovered: number;
  coveragePercent: number | null;
}

export interface CoverageGap {
  type: string;
  label: string;
  count: number;
  recommendation: string;
}

export interface CoverageScope {
  folderId?: number;
  tagIds?: number[];
}

export const CoveragePipelineAnnotation = Annotation.Root({
  coverageQuery: Annotation<string>(),
  coverageScope: Annotation<CoverageScope | undefined>(),
  coverageTotals: Annotation<CoverageAnalysisTotals | undefined>(),
  coverageGaps: Annotation<CoverageGap[]>({
    reducer: (a: CoverageGap[], b: CoverageGap[]) => [...a, ...b],
    default: () => [],
  }),
  coverageSummary: Annotation<string | undefined>(),
  references: Annotation<MessageReference[]>({
    reducer: (a: MessageReference[], b: MessageReference[]) => [...a, ...b],
    default: () => [],
  }),
  projectId: Annotation<number>(),
  actorId: Annotation<number>(),
});

export type CoveragePipelineState = typeof CoveragePipelineAnnotation.State;