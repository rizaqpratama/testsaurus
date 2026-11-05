import { Injectable } from '@nestjs/common';
import { CalculationBounds, TestCoverageHistory } from '@testsaurus/shared';
import { CaptureAllProjectCoverageUseCase } from '../features/capture-all-project-coverage/capture-all-project-coverage.use-case';
import { GetCatalogCoverageAnalysisUseCase } from '../features/get-catalog-coverage-analysis/get-catalog-coverage-analysis.use-case';
import { GetProjectCoverageHistoryUseCase } from '../features/get-project-coverage-history/get-project-coverage-history.use-case';
import { CatalogCoverageAnalysisEvidence, CatalogCoverageAnalysisInput } from './coverage-analysis.types';

@Injectable()
export class CoverageFacade {
  constructor(private readonly captures: CaptureAllProjectCoverageUseCase, private readonly historyQuery: GetProjectCoverageHistoryUseCase, private readonly analysis: GetCatalogCoverageAnalysisUseCase) {}
  analysisEvidence(input: CatalogCoverageAnalysisInput): Promise<CatalogCoverageAnalysisEvidence> { return this.analysis.execute(input); }
  history(projectId: number, bounds: CalculationBounds, definitionVersion?: number): Promise<TestCoverageHistory> {
    return this.historyQuery.execute({ projectId, bounds, definitionVersion });
  }
  captureAll(now?: Date): Promise<{ startedAt: string; projects: number; created: number; existing: number }> { return this.captures.execute({ now }); }
}
