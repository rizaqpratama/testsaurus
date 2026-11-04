import { Injectable } from '@nestjs/common';
import { CalculationBounds, TestCoverageHistory } from '@testsaurus/shared';
import { CaptureAllProjectCoverageUseCase } from '../features/capture-all-project-coverage/capture-all-project-coverage.use-case';
import { GetProjectCoverageHistoryUseCase } from '../features/get-project-coverage-history/get-project-coverage-history.use-case';

@Injectable()
export class CoverageFacade {
  constructor(private readonly captures: CaptureAllProjectCoverageUseCase, private readonly historyQuery: GetProjectCoverageHistoryUseCase) {}
  history(projectId: number, bounds: CalculationBounds, definitionVersion?: number): Promise<TestCoverageHistory> {
    return this.historyQuery.execute({ projectId, bounds, definitionVersion });
  }
  captureAll(now?: Date): Promise<{ startedAt: string; projects: number; created: number; existing: number }> { return this.captures.execute({ now }); }
}
