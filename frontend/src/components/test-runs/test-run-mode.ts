import type { TestRun } from '@/types';

export type TestRunIntegrationProvider = 'github' | 'bamboo';

export interface TestRunCapabilities {
  canEditResults: boolean;
  canUpdateRunStatus: boolean;
  canStartExecution: boolean;
  canTriggerBuild: boolean;
}

const MANUAL_CAPABILITIES: TestRunCapabilities = {
  canEditResults: true,
  canUpdateRunStatus: true,
  canStartExecution: true,
  canTriggerBuild: false,
};

const AUTOMATED_CAPABILITIES: TestRunCapabilities = {
  canEditResults: false,
  canUpdateRunStatus: false,
  canStartExecution: false,
  canTriggerBuild: true,
};

export function getTestRunCapabilities(run: TestRun): TestRunCapabilities {
  return run.executionMode === 'automated' ? AUTOMATED_CAPABILITIES : MANUAL_CAPABILITIES;
}

export function getTestRunIntegrationProvider(run: TestRun): TestRunIntegrationProvider | null {
  if (run.executionMode !== 'automated') return null;
  if (run.testSuiteBambooPlanId || run.testSuiteBambooPlan) return 'bamboo';
  if (run.testSuiteWorkflowId || run.testSuiteWorkflow) return 'github';

  const provider = (run.scopeFilter as { integrationProvider?: unknown } | null)?.integrationProvider;
  return provider === 'bamboo' ? 'bamboo' : 'github';
}
