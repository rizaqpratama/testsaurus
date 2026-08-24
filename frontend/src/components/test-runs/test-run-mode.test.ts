import { describe, expect, it } from 'vitest';
import type { TestRun } from '@/types';
import { getTestRunCapabilities, getTestRunIntegrationProvider } from './test-run-mode';

function run(overrides: Partial<TestRun> = {}): TestRun {
  return {
    id: 1,
    name: 'Run',
    description: null,
    status: 'not_started',
    projectId: 7,
    executionMode: 'manual',
    items: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as TestRun;
}

describe('test run mode policy', () => {
  it('gives manual runs result editing and manual execution capabilities', () => {
    expect(getTestRunCapabilities(run())).toEqual({
      canEditResults: true,
      canUpdateRunStatus: true,
      canStartExecution: true,
      canTriggerBuild: false,
    });
  });

  it('gives mapped GitHub runs build capabilities and locks pipeline-owned results', () => {
    const automated = run({ executionMode: 'automated', testSuiteWorkflowId: 3 });
    expect(getTestRunCapabilities(automated)).toEqual({
      canEditResults: false,
      canUpdateRunStatus: false,
      canStartExecution: false,
      canTriggerBuild: true,
    });
  });

  it('resolves the automated provider and never assigns one to a manual run', () => {
    expect(getTestRunIntegrationProvider(run())).toBeNull();
    expect(getTestRunIntegrationProvider(run({ executionMode: 'automated' }))).toBeNull();
    expect(getTestRunIntegrationProvider(run({
      executionMode: 'automated',
      scopeFilter: { integrationProvider: 'legacy' },
    }))).toBeNull();
  });
});
