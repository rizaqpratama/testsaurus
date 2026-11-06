import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { REQUIRED_SCOPE_KEY } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateTestRunArchivalPolicyController } from './create-test-run-archival-policy.controller';
import { CreateTestRunArchivalPolicyUseCase } from './create-test-run-archival-policy.use-case';

const payload = { name: 'Nightly', cronExpression: '0 2 * * *', olderThanDays: 30 };

function build() {
  const policyRepo = {
    create: vi.fn((value) => value),
    save: vi.fn(async (value) => ({ ...value, id: 'policy-1' })),
  };
  const scheduler = {
    create: vi.fn().mockResolvedValue({ id: 'schedule-1' }),
    update: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const policies = { get: vi.fn().mockResolvedValue({ id: 'policy-1' }) };
  const useCase = new CreateTestRunArchivalPolicyUseCase(policyRepo as never, scheduler as never, policies as never);
  return { useCase, policyRepo, scheduler, policies };
}

describe('CreateTestRunArchivalPolicyUseCase', () => {
  it('creates the schedule, saves the policy with defaults and points the schedule at it', async () => {
    const { useCase, policyRepo, scheduler, policies } = build();

    const result = await useCase.execute({ projectId: 4, payload });

    expect(scheduler.create).toHaveBeenCalledWith({
      name: 'Nightly', jobType: 'test-run-archival', payload: { projectId: 4 },
      cronExpression: '0 2 * * *', timezone: 'UTC', isEnabled: true, projectId: 4,
    });
    expect(policyRepo.save).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 4, scheduleId: 'schedule-1', statusMode: null, statuses: [], nameMode: null, namePattern: null, executionMode: null, olderThanDays: 30,
    }));
    expect(scheduler.update).toHaveBeenCalledWith('schedule-1', { payload: { policyId: 'policy-1', projectId: 4 } });
    expect(policies.get).toHaveBeenCalledWith(4, 'policy-1');
    expect(result).toEqual({ id: 'policy-1' });
  });

  it('does not create a schedule when the criteria are invalid', async () => {
    const { useCase, scheduler } = build();

    await expect(useCase.execute({ projectId: 4, payload: { ...payload, olderThanDays: 0 } })).rejects.toThrow('olderThanDays');

    expect(scheduler.create).not.toHaveBeenCalled();
  });

  it('removes the schedule it created when saving the policy fails', async () => {
    const { useCase, policyRepo, scheduler } = build();
    policyRepo.save.mockRejectedValueOnce(new Error('db down'));

    await expect(useCase.execute({ projectId: 4, payload })).rejects.toThrow('db down');

    expect(scheduler.remove).toHaveBeenCalledWith('schedule-1');
  });

  it('keeps the original error when removing the schedule also fails', async () => {
    const { useCase, policyRepo, scheduler } = build();
    policyRepo.save.mockRejectedValueOnce(new Error('db down'));
    scheduler.remove.mockRejectedValueOnce(new Error('cleanup failed'));

    await expect(useCase.execute({ projectId: 4, payload })).rejects.toThrow('db down');
  });
});

describe('CreateTestRunArchivalPolicyController', () => {
  it('requires MANAGE_TEST_RUN_ARCHIVAL', () => {
    const controller = new CreateTestRunArchivalPolicyController({} as never);
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.create).scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
  });
});
