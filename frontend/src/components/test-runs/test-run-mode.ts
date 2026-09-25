import type { TestRun } from '@/types';

export type TestRunIntegrationProvider = 'github';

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
  if (run.executionMode !== 'automated') return MANUAL_CAPABILITIES;
  return {
    ...AUTOMATED_CAPABILITIES,
    canTriggerBuild: getTestRunIntegrationProvider(run) === 'github',
  };
}

export function getTestRunIntegrationProvider(run: TestRun): TestRunIntegrationProvider | null {
  if (run.executionMode !== 'automated') return null;
  if (run.testSuiteWorkflowId || run.testSuiteWorkflow) return 'github';

  const provider = (run.scopeFilter as { integrationProvider?: unknown } | null)?.integrationProvider;
  return provider === 'github' ? 'github' : null;
}
