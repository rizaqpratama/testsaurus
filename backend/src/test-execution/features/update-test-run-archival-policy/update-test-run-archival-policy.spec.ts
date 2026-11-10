import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { REQUIRED_SCOPE_KEY } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateTestRunArchivalPolicyController } from './update-test-run-archival-policy.controller';
import { UpdateTestRunArchivalPolicyUseCase } from './update-test-run-archival-policy.use-case';

function build() {
  const entity = {
    id: 'policy-1', scheduleId: 'schedule-1', olderThanDays: 30, statusMode: null, statuses: [], nameMode: null, namePattern: null, executionMode: null,
    schedule: { name: 'Nightly', cronExpression: '0 2 * * *', timezone: 'Europe/Paris', isEnabled: false },
  };
  const policyRepo = { save: vi.fn(async (value) => value) };
  const scheduler = { update: vi.fn().mockResolvedValue(undefined) };
  const policies = { findOwned: vi.fn().mockResolvedValue(entity), get: vi.fn().mockResolvedValue({ id: 'policy-1' }) };
  return { entity, policyRepo, scheduler, policies, useCase: new UpdateTestRunArchivalPolicyUseCase(policyRepo as never, scheduler as never, policies as never) };
}

describe('UpdateTestRunArchivalPolicyUseCase', () => {
  it('merges the payload over the stored policy and schedule', async () => {
    const { useCase, policyRepo, scheduler, policies } = build();

    await useCase.execute({ projectId: 4, id: 'policy-1', payload: { olderThanDays: 7, statusMode: 'in', statuses: ['failed'] } });

    expect(policyRepo.save).toHaveBeenCalledWith(expect.objectContaining({ olderThanDays: 7, statusMode: 'in', statuses: ['failed'], nameMode: null }));
    expect(scheduler.update).toHaveBeenCalledWith('schedule-1', {
      name: 'Nightly', cronExpression: '0 2 * * *', timezone: 'Europe/Paris', isEnabled: false, payload: { policyId: 'policy-1', projectId: 4 },
    });
    expect(policies.get).toHaveBeenCalledWith(4, 'policy-1');
  });

  it('can clear a criterion by sending null', async () => {
    const { useCase, entity, policyRepo } = build();
    Object.assign(entity, { nameMode: 'matches', namePattern: 'keep' });

    await useCase.execute({ projectId: 4, id: 'policy-1', payload: { nameMode: null, namePattern: null } });

    expect(policyRepo.save).toHaveBeenCalledWith(expect.objectContaining({ nameMode: null, namePattern: null }));
  });

  it('rejects an update that leaves the merged criteria invalid without touching storage', async () => {
    const { useCase, policyRepo, scheduler } = build();

    await expect(useCase.execute({ projectId: 4, id: 'policy-1', payload: { statusMode: 'in' } })).rejects.toThrow('statuses must be provided');

    expect(policyRepo.save).not.toHaveBeenCalled();
    expect(scheduler.update).not.toHaveBeenCalled();
  });
});

describe('UpdateTestRunArchivalPolicyController', () => {
  it('requires MANAGE_TEST_RUN_ARCHIVAL', () => {
    const controller = new UpdateTestRunArchivalPolicyController({} as never);
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.update).scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
  });
});
