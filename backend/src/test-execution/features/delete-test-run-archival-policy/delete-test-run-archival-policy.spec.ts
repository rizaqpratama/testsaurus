import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { REQUIRED_SCOPE_KEY } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { DeleteTestRunArchivalPolicyController } from './delete-test-run-archival-policy.controller';
import { DeleteTestRunArchivalPolicyUseCase } from './delete-test-run-archival-policy.use-case';

describe('DeleteTestRunArchivalPolicyUseCase', () => {
  it('removes the schedule before deleting the policy row', async () => {
    const order: string[] = [];
    const policyRepo = { delete: vi.fn(async () => { order.push('policy'); }) };
    const scheduler = { remove: vi.fn(async () => { order.push('schedule'); }) };
    const policies = { findOwned: vi.fn().mockResolvedValue({ id: 'policy-1', scheduleId: 'schedule-1' }) };

    const result = await new DeleteTestRunArchivalPolicyUseCase(policyRepo as never, scheduler as never, policies as never)
      .execute({ projectId: 4, id: 'policy-1' });

    expect(result).toEqual({ deleted: true });
    expect(order).toEqual(['schedule', 'policy']);
    expect(policyRepo.delete).toHaveBeenCalledWith({ id: 'policy-1' });
  });

  it('does not delete anything for a policy outside the project', async () => {
    const policyRepo = { delete: vi.fn() };
    const scheduler = { remove: vi.fn() };
    const policies = { findOwned: vi.fn().mockRejectedValue(new NotFoundException('nope')) };

    await expect(new DeleteTestRunArchivalPolicyUseCase(policyRepo as never, scheduler as never, policies as never)
      .execute({ projectId: 4, id: 'policy-1' })).rejects.toThrow(NotFoundException);

    expect(scheduler.remove).not.toHaveBeenCalled();
    expect(policyRepo.delete).not.toHaveBeenCalled();
  });
});

describe('DeleteTestRunArchivalPolicyController', () => {
  it('requires MANAGE_TEST_RUN_ARCHIVAL', () => {
    const controller = new DeleteTestRunArchivalPolicyController({} as never);
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.remove).scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
  });
});
