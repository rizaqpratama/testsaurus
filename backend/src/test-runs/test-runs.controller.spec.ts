import { TestRunsController } from './test-runs.controller';
import type { TestRunsService } from './test-runs.service';
import type { StorageService } from '../storage/storage.service';
import type { Response } from 'express';

describe('TestRunsController.serveFile', () => {
  let controller: TestRunsController;
  let storage: { getObjectStream: ReturnType<typeof vi.fn> };
  let res: { setHeader: ReturnType<typeof vi.fn>; headers: Record<string, string> };
  let body: { pipe: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    body = { pipe: vi.fn() };
    storage = { getObjectStream: vi.fn() };
    res = {
      headers: {},
      setHeader: vi.fn(function (this: any, name: string, value: string) {
        this.headers[name] = value;
      }),
    };
    controller = new TestRunsController({} as TestRunsService, storage as unknown as StorageService);
  });

  it('serves an HTML-keyed object as a safe, non-renderable attachment regardless of the stored Content-Type', async () => {
    storage.getObjectStream.mockResolvedValue({ body, contentType: 'text/html', contentLength: 42 });

    await controller.serveFile('some-uuid.html', res as unknown as Response);

    expect(res.headers['Content-Type']).toBe('application/octet-stream');
    expect(res.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(res.headers['Content-Disposition']).toBe('attachment; filename="some-uuid.html"');
    expect(body.pipe).toHaveBeenCalledWith(res);
  });

  it('serves a PNG-keyed object inline with a correct Content-Type', async () => {
    storage.getObjectStream.mockResolvedValue({ body, contentType: 'image/png', contentLength: 42 });

    await controller.serveFile('some-uuid.png', res as unknown as Response);

    expect(res.headers['Content-Type']).toBe('image/png');
    expect(res.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(res.headers['Content-Disposition']).toBe('inline; filename="some-uuid.png"');
  });

  it('treats an SVG-keyed object as unsafe to render inline', async () => {
    storage.getObjectStream.mockResolvedValue({ body, contentType: 'image/svg+xml', contentLength: 10 });

    await controller.serveFile('some-uuid.svg', res as unknown as Response);

    expect(res.headers['Content-Type']).toBe('application/octet-stream');
    expect(res.headers['Content-Disposition']).toBe('attachment; filename="some-uuid.svg"');
  });
});
