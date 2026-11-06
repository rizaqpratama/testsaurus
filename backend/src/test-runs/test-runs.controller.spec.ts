import type { Response } from 'express';
import { API_KEY_AUTH_FLAG } from '../identity/public/api-key.guard';
import { REQUIRED_SCOPE_KEY, type ScopeMeta } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { IS_PUBLIC_KEY } from '../identity/public/skip-auth.decorator';
import type { StorageService } from '../storage/storage.service';
import type { GithubDispatchScheduleService } from './github-dispatch-schedule.service';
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
      {} as StorageService,
      {} as GithubDispatchScheduleService,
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

describe('TestRunsController.serveFile', () => {
  let controller: TestRunsController;
  let service: { resolveArtifactDownloadName: ReturnType<typeof vi.fn> };
  let storage: { getObjectStream: ReturnType<typeof vi.fn> };
  let res: { setHeader: ReturnType<typeof vi.fn>; headers: Record<string, string> };
  let body: { pipe: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    body = { pipe: vi.fn() };
    service = {
      resolveArtifactDownloadName: vi.fn(async (key: string) => key.split('/').pop() || 'download'),
    };
    storage = { getObjectStream: vi.fn() };
    res = {
      headers: {},
      setHeader: vi.fn(function (this: any, name: string, value: string) {
        this.headers[name] = value;
      }),
    };
    controller = new TestRunsController(
      service as unknown as TestRunsService,
      storage as unknown as import('../storage/storage.service').StorageService,
      {} as unknown as GithubDispatchScheduleService,
    );
  });

  it('serves an HTML-keyed object as a safe, non-renderable attachment regardless of the stored Content-Type', async () => {
    storage.getObjectStream.mockResolvedValue({ body, contentType: 'text/html', contentLength: 42 });

    await controller.serveFile('some-uuid.html', res as unknown as Response);

    expect(res.headers['Content-Type']).toBe('application/octet-stream');
    expect(res.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(res.headers['Content-Disposition']).toContain('attachment; filename="some-uuid.html"');
    expect(res.headers['Content-Security-Policy']).toBe("default-src 'none'; sandbox");
    expect(body.pipe).toHaveBeenCalledWith(res);
  });

  it('serves a PNG-keyed object inline with a correct Content-Type', async () => {
    storage.getObjectStream.mockResolvedValue({ body, contentType: 'image/png', contentLength: 42 });

    await controller.serveFile('some-uuid.png', res as unknown as Response);

    expect(res.headers['Content-Type']).toBe('image/png');
    expect(res.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(res.headers['Content-Disposition']).toContain('inline; filename="some-uuid.png"');
  });

  it('treats an SVG-keyed object as unsafe to render inline', async () => {
    storage.getObjectStream.mockResolvedValue({ body, contentType: 'image/svg+xml', contentLength: 10 });

    await controller.serveFile('some-uuid.svg', res as unknown as Response);

    expect(res.headers['Content-Type']).toBe('application/octet-stream');
    expect(res.headers['Content-Disposition']).toContain('attachment; filename="some-uuid.svg"');
  });
});

/**
 * Issue #96 (pen test finding #3): GET /uploads/*key was @SkipAuth() with no
 * authorization, so anyone who guessed a storage key got the object — and the
 * bucket also holds project backup archives, AI chat context files and knowledge
 * uploads, none of which this route should ever have served.
 *
 * These assert the decorators rather than a call, because that is where the whole
 * fix lives: the guards do the work, and removing either decorator silently
 * reopens the hole.
 */
describe('TestRunsController.serveFile authorization', () => {
  const handler = TestRunsController.prototype.serveFile;

  it('is no longer exempt from authentication', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeFalsy();
  });

  it('requires read access to the test run the artifact belongs to', () => {
    const meta = Reflect.getMetadata(REQUIRED_SCOPE_KEY, handler) as ScopeMeta | undefined;

    expect(meta?.scopes).toContain(Scope.READ_TEST_RUNS);
    // The entity type is what tells the guard to resolve the project from the
    // storage key; without it the key resolves to nothing and every request 403s.
    expect(meta?.entityType).toBe('TestRunArtifact');
  });
});

describe('TestRunsController.findOne', () => {
  let controller: TestRunsController;
  let service: { findOne: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    service = { findOne: vi.fn() };
    controller = new TestRunsController(
      service as unknown as TestRunsService,
      {} as StorageService,
      {} as GithubDispatchScheduleService,
    );
  });

  it('includes items by default when includeItems query param is omitted', () => {
    controller.findOne(375, '806');

    expect(service.findOne).toHaveBeenCalledWith(375, 806);
  });

  it('forwards includeItems: false when includeItems=false or includeItems=0', () => {
    controller.findOne(375, undefined, 'false');
    controller.findOne(375, '806', '0');

    expect(service.findOne).toHaveBeenNthCalledWith(1, 375, undefined, { includeItems: false });
    expect(service.findOne).toHaveBeenNthCalledWith(2, 375, 806, { includeItems: false });
  });
});
