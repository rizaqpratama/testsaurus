import { describe, expect, it, vi } from 'vitest';
import { API_KEY_AUTH_FLAG } from '../../../identity/public/api-key.guard';
import { UpdateTestRunItemController } from './update-test-run-item.controller';

describe('UpdateTestRunItemController authentication context', () => {
  const build = () => {
    const operation = { execute: vi.fn() };
    return { operation, controller: new UpdateTestRunItemController(operation as never) };
  };

  it('threads API-key authentication through the numeric item PATCH route', () => {
    const { controller, operation } = build();
    const req = { user: { id: 7, auth0Sub: 'auth0|7' }, [API_KEY_AUTH_FLAG]: true } as any;

    controller.updateItem(11, { executionStatus: 'passed' }, req);

    expect(operation.execute).toHaveBeenCalledWith({
      id: 11,
      dto: { executionStatus: 'passed' },
      actor: { id: 7, sub: 'auth0|7' },
      auth: { isApiKey: true },
    });
  });

  it('does not infer API-key authentication from the attached user', () => {
    const { controller, operation } = build();

    controller.updateItem(11, { executionStatus: 'passed' }, { user: { id: 7, auth0Sub: 'auth0|7' } } as any);

    expect(operation.execute).toHaveBeenCalledWith({
      id: 11,
      dto: { executionStatus: 'passed' },
      actor: { id: 7, sub: 'auth0|7' },
      auth: { isApiKey: false },
    });
  });
});
