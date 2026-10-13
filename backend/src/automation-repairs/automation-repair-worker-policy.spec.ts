import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AutomationRepairWorkerPolicy } from './automation-repair-worker-policy';

const projectIdsKey = 'AUTOMATION_REPAIR_WORKER_PROJECT_IDS';
const repositoriesKey = 'AUTOMATION_REPAIR_WORKER_REPOSITORIES';

function policyFor(values: Record<string, string | undefined>): AutomationRepairWorkerPolicy {
  const config = { get: vi.fn((key: string) => values[key]) };
  return new AutomationRepairWorkerPolicy(config as never);
}

describe('AutomationRepairWorkerPolicy', () => {
  it('fails closed when the worker has no explicit project assignment', () => {
    const policy = policyFor({ [repositoriesKey]: '*' });

    expect(() => policy.assignment()).toThrow(ServiceUnavailableException);
    expect(() => policy.assignment()).toThrow(/AUTOMATION_REPAIR_WORKER_PROJECT_IDS/);
  });

  it('fails closed when the worker has no repository assignment', () => {
    const policy = policyFor({ [projectIdsKey]: '1, 2' });

    expect(() => policy.assignment()).toThrow(ServiceUnavailableException);
    expect(() => policy.assignment()).toThrow(/AUTOMATION_REPAIR_WORKER_REPOSITORIES/);
  });

  it('accepts explicit projects with a wildcard repository assignment', () => {
    const policy = policyFor({ [projectIdsKey]: '1, 2, 2', [repositoriesKey]: '*' });

    expect(policy.assignment()).toEqual({ projectIds: [1, 2], repositories: null });
    expect(() => policy.assertJob({ projectId: 2, repositoryOwner: 'qa-team', repositoryName: 'qa-orders' })).not.toThrow();
  });

  it('reports readiness only for assigned projects with an overlapping repository', () => {
    const policy = policyFor({ [projectIdsKey]: '1', [repositoriesKey]: 'qa-team/qa-orders' });
    expect(policy.servesProject(1, ['qa-team/qa-orders'])).toBe(true);
    expect(policy.servesProject(1, ['other-team/qa-billing'])).toBe(false);
    expect(policy.servesProject(2, ['qa-team/qa-orders'])).toBe(false);
    expect(policyFor({}).servesProject(1, ['qa-team/qa-orders'])).toBe(false);
  });
  it('rejects jobs in an unassigned project or repository', () => {
    const policy = policyFor({ [projectIdsKey]: '1,2', [repositoriesKey]: 'qa-team/qa-orders' });

    expect(() => policy.assertJob({ projectId: 3, repositoryOwner: 'qa-team', repositoryName: 'qa-orders' })).toThrow(ForbiddenException);
    expect(() => policy.assertJob({ projectId: 1, repositoryOwner: 'other-team', repositoryName: 'qa-orders' })).toThrow(ForbiddenException);
  });
});
