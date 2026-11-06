import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { REQUIRED_SCOPE_KEY } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTestRunArchivalExecutionsController } from './list-test-run-archival-executions.controller';
import { ListTestRunArchivalExecutionsUseCase } from './list-test-run-archival-executions.use-case';

describe('ListTestRunArchivalExecutionsUseCase', () => {
  it('maps the schedule executions of the owned policy', async () => {
    const scheduler = { getExecutions: vi.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }]) };
    const policies = {
      findOwned: vi.fn().mockResolvedValue({ scheduleId: 'schedule-1' }),
      toExecution: vi.fn((execution) => ({ id: `view-${execution.id}` })),
    };

    const result = await new ListTestRunArchivalExecutionsUseCase(scheduler as never, policies as never).execute({ projectId: 4, id: 'policy-1' });

    expect(scheduler.getExecutions).toHaveBeenCalledWith('schedule-1');
    expect(result).toEqual([{ id: 'view-a' }, { id: 'view-b' }]);
  });
});

describe('ListTestRunArchivalExecutionsController', () => {
  it('requires MANAGE_TEST_RUN_ARCHIVAL', () => {
    const controller = new ListTestRunArchivalExecutionsController({} as never);
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, controller.executions).scopes).toEqual([Scope.MANAGE_TEST_RUN_ARCHIVAL]);
  });
});
