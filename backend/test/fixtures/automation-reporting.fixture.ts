import type { } from '../../src/identity/public/identity-audit.facade';
import { AuditActor } from '../../src/identity/public/audit-record';
import type { CalculationBounds } from '@testsaurus/shared';
import { AutomationBuildExclusions } from '../../src/test-execution/domain/automation-build-exclusions';
import { AutomationFailureRateQuality } from '../../src/test-execution/domain/automation-failure-rate-quality';
import { DashboardAutomationSelections } from '../../src/test-execution/domain/dashboard-automation-selections';
import { CalculateAutomationFailureRatesUseCase } from '../../src/test-execution/features/calculate-automation-failure-rates/calculate-automation-failure-rates.use-case';
import { GetAutomationFailureRateHistoryUseCase } from '../../src/test-execution/features/get-automation-failure-rate-history/get-automation-failure-rate-history.use-case';
import { ListAutomationFailureRateContributorsUseCase } from '../../src/test-execution/features/list-automation-failure-rate-contributors/list-automation-failure-rate-contributors.use-case';
import { ListAutomationFailureRateRunsUseCase } from '../../src/test-execution/features/list-automation-failure-rate-runs/list-automation-failure-rate-runs.use-case';
import { ReplaceDashboardAutomationTestRunsUseCase } from '../../src/test-execution/features/replace-dashboard-automation-test-runs/replace-dashboard-automation-test-runs.use-case';
import { UpdateBuildExclusionUseCase } from '../../src/test-execution/features/update-build-exclusion/update-build-exclusion.use-case';
import { UpdateDashboardAutomationTestRunsUseCase } from '../../src/test-execution/features/update-dashboard-automation-test-runs/update-dashboard-automation-test-runs.use-case';

/** Composes the saved-calculation readers from their slices over the given repositories. */
export function automationReaders(snapshots: any, sources: any, settings: any, runs: any, executions: any, quality: { quality(projectId: number): Promise<any> }) {
  const history = new GetAutomationFailureRateHistoryUseCase(snapshots, settings, quality as AutomationFailureRateQuality);
  const runSummaries = new ListAutomationFailureRateRunsUseCase(snapshots, sources);
  const contributors = new ListAutomationFailureRateContributorsUseCase(snapshots, sources, runs, executions);
  return {
    history: (projectId: number, period: CalculationBounds) => history.execute({ projectId, period }),
    latestInPeriod: async (projectId: number, period: CalculationBounds) => (await history.execute({ projectId, period })).latest,
    runSummaries: (projectId: number, snapshotId: number) => runSummaries.execute({ projectId, snapshotId }),
    contributors: (projectId: number, snapshotId: number, page?: number, limit?: number, testRunId?: number) =>
      contributors.execute({ projectId, snapshotId, page, limit, testRunId }),
  };
}

/** Composes selections, quality and calculation over the given repositories and dependencies. */
export function automationReporting(
  db: any, selectionRepo: any, snapshotRepo: any, sourceRepo: any, settingsRepo: any, runRepo: any, executionRepo: any, itemRepo: any,
  audit: any, catalog: any, scopes: any,
) {
  const quality = new AutomationFailureRateQuality(selectionRepo, snapshotRepo, settingsRepo);
  const selections = new DashboardAutomationSelections(db, selectionRepo, audit, catalog, scopes);
  const calculation = new CalculateAutomationFailureRatesUseCase(db, selectionRepo, snapshotRepo, sourceRepo, runRepo, executionRepo, itemRepo);
  const replace = new ReplaceDashboardAutomationTestRunsUseCase(selections);
  const update = new UpdateDashboardAutomationTestRunsUseCase(selections);
  return {
    selections: (projectId: number) => selections.list(projectId),
    replaceSelections: (projectId: number, testRunIds: number[], actor: AuditActor) => replace.execute({ projectId, testRunIds, actor }),
    updateSelections: (projectId: number, addTestRunIds: number[], removeTestRunIds: number[], actor: AuditActor) =>
      update.execute({ projectId, addTestRunIds, removeTestRunIds, actor }),
    quality: (projectId: number) => quality.quality(projectId),
    calculateAll: () => calculation.execute(),
    calculateProject: (projectId: number) => calculation.calculateProject(projectId),
  };
}

/** Composes build exclusion listing and updates. */
export function buildExclusions(db: any, catalog: any, scopes: any) {
  const list = new AutomationBuildExclusions(db);
  const update = new UpdateBuildExclusionUseCase(db, catalog, scopes);
  return {
    list: (projectId: number, testRunId?: number) => list.list(projectId, testRunId),
    update: (projectId: number, executionId: number, change: { excluded: boolean; reason: string }, actor: { id: number; name?: string; email?: string }) =>
      update.execute({ projectId, executionId, change, actor }),
  };
}
