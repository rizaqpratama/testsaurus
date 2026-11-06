import { Controller, Get, Param, ParseIntPipe, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import type { Response } from 'express';
import { contentDispositionHeader } from '../../../test-runs/artifact-file-types';
import { DownloadTestRunReportAttachmentUseCase } from './download-test-run-report-attachment.use-case';

@ApiTags('TestRunReports')
@Controller('projects/:projectId/test-runs/:runId/reports')
export class DownloadTestRunReportAttachmentController {
  constructor(private readonly operation: DownloadTestRunReportAttachmentUseCase) {}

  @Get('attachments/:attachmentId')
  @ApiOperation({ operationId: 'TestRunReportsController_attachment', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  async attachment(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Param('attachmentId') attachmentId: string,
    @Query('inline') inline: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const mode = inline === '1' || inline === 'true' ? 'inline' : 'download';
    const file = await this.operation.execute({ projectId, runId, attachmentId, mode });
    // @Res() without passthrough skips the JSON envelope. A StreamableFile
    // returned through the interceptor is wrapped as { data, meta } and the
    // viewer receives an error instead of the file.
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', contentDispositionHeader(file.inline, file.fileName));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (file.contentLength) res.setHeader('Content-Length', String(file.contentLength));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    file.body.pipe(res);
  }
}
