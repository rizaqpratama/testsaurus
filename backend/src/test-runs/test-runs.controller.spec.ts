import type { Response } from 'express';
import { API_KEY_AUTH_FLAG } from '../identity/public/api-key.guard';
import { REQUIRED_SCOPE_KEY, type ScopeMeta } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { IS_PUBLIC_KEY } from '../identity/public/skip-auth.decorator';
import type { StorageService } from '../storage/storage.service';
import type { TestRunReader } from '../test-execution/domain/test-run-reader';
import type { GithubDispatchSchedules } from '../test-execution/domain/github-dispatch-schedules';
import { TestRunsController } from './test-runs.controller';
import type { TestRunsService } from './test-runs.service';

describe('TestRunsController item update authentication context', () => {
  let controller: TestRunsController;
  let service: {
    updateItem: ReturnType<typeof vi.fn>;
    updateItemInRun: ReturnType<typeof vi.fn>;
    updateItemByTcRefId: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    service = {
      updateItem: vi.fn(),
      updateItemInRun: vi.fn(),
      updateItemByTcRefId: vi.fn(),
    };
    controller = new TestRunsController(
      service as unknown as TestRunsService,
      {} as GithubDispatchSchedules,
      {} as TestRunReader,
    );
  });

  it('threads API-key authentication through numeric item PATCH routes', () => {
    const req = { user: { id: 7, auth0Sub: 'auth0|7' }, [API_KEY_AUTH_FLAG]: true } as any;

    controller.updateItem(11, { executionStatus: 'passed' }, req);
    controller.updateRunItem(3, 11, { notes: 'triaged' }, req);

    expect(service.updateItem).toHaveBeenCalledWith(
      11,
      { executionStatus: 'passed' },
      { id: 7, sub: 'auth0|7' },
      { isApiKey: true },
    );
    expect(service.updateItemInRun).toHaveBeenCalledWith(
      3,
      11,
      { notes: 'triaged' },
      { id: 7, sub: 'auth0|7' },
      { isApiKey: true },
    );
  });

  it('uses explicit run, execution, and tcRefId for live reporting', () => {
    const req = { user: { id: 7, auth0Sub: 'auth0|7' }, [API_KEY_AUTH_FLAG]: true } as any;

    controller.updateItemByTcRefId(3, 9, { tcRefId: '@LOGIN#2', executionStatus: 'failed' }, req);

    expect(service.updateItemByTcRefId).toHaveBeenCalledWith(
      3,
      9,
      '@LOGIN#2',
      { executionStatus: 'failed' },
      { id: 7, sub: 'auth0|7' },
      { isApiKey: true },
    );
  });

  it('does not infer API-key authentication from the attached user', () => {
    controller.updateItem(11, { executionStatus: 'passed' }, {
      user: { id: 7, auth0Sub: 'auth0|7' },
    } as any);

    expect(service.updateItem).toHaveBeenCalledWith(
      11,
      { executionStatus: 'passed' },
      { id: 7, sub: 'auth0|7' },
      { isApiKey: false },
    );
  });
});
