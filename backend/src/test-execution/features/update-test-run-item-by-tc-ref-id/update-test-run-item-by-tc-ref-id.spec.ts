import { describe, expect, it, vi } from 'vitest';
import { API_KEY_AUTH_FLAG } from '../../../identity/public/api-key.guard';
import { UpdateTestRunItemByTcRefIdController } from './update-test-run-item-by-tc-ref-id.controller';

describe('UpdateTestRunItemByTcRefIdController', () => {
  it('uses explicit run, execution, and tcRefId for live reporting', () => {
    const operation = { execute: vi.fn() };
    const controller = new UpdateTestRunItemByTcRefIdController(operation as never);
    const req = { user: { id: 7, auth0Sub: 'auth0|7' }, [API_KEY_AUTH_FLAG]: true } as any;

    controller.updateItemByTcRefId(3, 9, { tcRefId: '@LOGIN#2', executionStatus: 'failed' }, req);

    expect(operation.execute).toHaveBeenCalledWith({
      testRunId: 3,
      executionId: 9,
      tcRefId: '@LOGIN#2',
      dto: { executionStatus: 'failed' },
      actor: { id: 7, sub: 'auth0|7' },
      auth: { isApiKey: true },
    });
  });
});
