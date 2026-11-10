import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { REQUIRED_SCOPE_KEY } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTestRunArchivalPoliciesController } from './list-test-run-archival-policies.controller';
import { ListTestRunArchivalPoliciesUseCase } from './list-test-run-archival-policies.use-case';

describe('ListTestRunArchivalPoliciesUseCase', () => {
  it('lists the policies of the project', async () => {
    const policies = { list: vi.fn().mockResolvedValue([{ id: 'policy-1' }]) };

    const result = await new ListTestRunArchivalPoliciesUseCase(policies as never).execute({ projectId: 4 });

    expect(policies.list).toHaveBeenCalledWith(4);
    expect(result).toEqual([{ id: 'policy-1' }]);
  });
});

describe('ListTestRunArchivalPoliciesController', () => {
  it('requires MANAGE_TEST_RUN_ARCHIVAL', () => {
    const controller = new ListTestRunArchivalPoliciesController({} as never);
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.list).scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
  });
});
