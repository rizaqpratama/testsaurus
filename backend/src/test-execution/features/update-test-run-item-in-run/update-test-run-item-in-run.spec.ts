import { describe, expect, it, vi } from 'vitest';
import { API_KEY_AUTH_FLAG } from '../../../identity/public/api-key.guard';
import { UpdateTestRunItemInRunController } from './update-test-run-item-in-run.controller';

describe('UpdateTestRunItemInRunController authentication context', () => {
  it('threads API-key authentication through the run-scoped item PATCH route', () => {
    const operation = { execute: vi.fn() };
    const controller = new UpdateTestRunItemInRunController(operation as never);
    const req = { user: { id: 7, auth0Sub: 'auth0|7' }, [API_KEY_AUTH_FLAG]: true } as any;

    controller.updateRunItem(3, 11, { notes: 'triaged' }, req);

    expect(operation.execute).toHaveBeenCalledWith({
      testRunId: 3,
      itemId: 11,
      dto: { notes: 'triaged' },
      actor: { id: 7, sub: 'auth0|7' },
      auth: { isApiKey: true },
    });
  });
});
