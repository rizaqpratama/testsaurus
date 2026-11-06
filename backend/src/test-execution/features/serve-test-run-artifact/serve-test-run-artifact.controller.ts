import {
  Controller,
  Get,
  Param,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { StorageService } from '../../../storage/storage.service';
import { contentDispositionHeader, resolveServedFile } from '../../../test-runs/artifact-file-types';
import { canonicalArtifactStorageKey } from '../../../test-runs/artifact-storage-key';
import { ServeTestRunArtifactUseCase } from './serve-test-run-artifact.use-case';

@ApiTags('TestRuns')
@Controller()
export class ServeTestRunArtifactController {
  constructor(
    private readonly operation: ServeTestRunArtifactUseCase,
    private readonly storage: StorageService,
  ) {}

  // Served outside the api/v1 prefix via setGlobalPrefix exclusion in main.ts.
  // Issue #96: the guard resolves the owning project from the storage key, which
  // also confines this route to test-run artifacts — the bucket it reads from
  // holds backup archives and AI chat uploads too, and a key that belongs to no
  // artifact resolves to no project and is refused.
  @Get('uploads/*key')
  @ApiOperation({ operationId: 'TestRunsController_serveFile', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRunArtifact')
  async serveFile(@Param('key') key: string | string[], @Res() res: Response) {
    const objectKey = canonicalArtifactStorageKey(Array.isArray(key) ? key.join('/') : key);
    const { body, contentLength } = await this.storage.getObjectStream(objectKey);

    // Content-Type comes from the stored key's extension, never from the
    // Content-Type the uploader declared — that header is attacker-controlled
    // and echoing it back would let an attachment execute as a page on this
    // origin. Anything unrecognised is served as an opaque download.
    const { contentType, inline } = resolveServedFile(objectKey);
    const downloadName = await this.operation.execute({ storedKey: objectKey });

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', contentDispositionHeader(inline, downloadName));
    // Stops browsers from second-guessing the type we just pinned down.
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Backstop: if anything ever renders here, it can load nothing and run nothing.
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (contentLength) res.setHeader('Content-Length', contentLength);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    body.pipe(res);
  }
}
