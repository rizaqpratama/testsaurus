import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { REQUIRED_SCOPE_KEY } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { TriggerTestRunArchivalPolicyController } from './trigger-test-run-archival-policy.controller';
import { TriggerTestRunArchivalPolicyUseCase } from './trigger-test-run-archival-policy.use-case';

describe('TriggerTestRunArchivalPolicyUseCase', () => {
  it('triggers the policy schedule and returns the execution view', async () => {
    const execution = { id: 'execution-1' };
    const scheduler = { trigger: vi.fn().mockResolvedValue(execution) };
    const policies = {
      findOwned: vi.fn().mockResolvedValue({ scheduleId: 'schedule-1' }),
      toExecution: vi.fn().mockReturnValue({ id: 'view' }),
    };

    const result = await new TriggerTestRunArchivalPolicyUseCase(scheduler as never, policies as never).execute({ projectId: 4, id: 'policy-1' });

    expect(policies.findOwned).toHaveBeenCalledWith(4, 'policy-1');
    expect(scheduler.trigger).toHaveBeenCalledWith('schedule-1');
    expect(policies.toExecution).toHaveBeenCalledWith(execution);
    expect(result).toEqual({ id: 'view' });
  });
});

describe('TriggerTestRunArchivalPolicyController', () => {
  it('requires MANAGE_TEST_RUN_ARCHIVAL', () => {
    const controller = new TriggerTestRunArchivalPolicyController({} as never);
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.trigger).scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
  });
});
