import { TestRunsController } from './test-runs.controller';
import { IS_PUBLIC_KEY } from '../common/decorators/skip-auth.decorator';
import { REQUIRED_SCOPE_KEY, type ScopeMeta } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import type { TestRunsService } from './test-runs.service';
import type { GithubDispatchScheduleService } from './github-dispatch-schedule.service';
import type { TestRunNotificationService } from './test-run-notification.service';
import type { Response } from 'express';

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
      {} as unknown as TestRunNotificationService,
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
