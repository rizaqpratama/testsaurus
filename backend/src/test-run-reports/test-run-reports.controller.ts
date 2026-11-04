import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { AllureReportOutcome, TestRunReportTreeView } from '@testsaurus/shared';
import type { Response } from 'express';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { contentDispositionHeader } from '../test-runs/artifact-file-types';
import { ReportTreeQueryDto } from './dto/report-tree-query.dto';
import { TestRunReportsService } from './test-run-reports.service';

@Controller('projects/:projectId/test-runs/:runId/reports')
export class TestRunReportsController {
  constructor(private readonly service: TestRunReportsService) {}

  @Get()
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  overview(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query('build', ParseIntPipe) build: number) {
    return this.service.getOverview(projectId, runId, build);
  }

  @Get('status')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  status(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query('build', ParseIntPipe) build: number) {
    return this.service.getPollStatus(projectId, runId, build);
  }

  @Post('regenerate')
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  regenerate(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query('build', ParseIntPipe) build: number) {
    return this.service.regenerate(projectId, runId, build);
  }

  @Get('scenarios')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  scenarios(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Query() query: ReportTreeQueryDto,
  ) {
    return this.tree(projectId, runId, 'suites', query);
  }

  @Get('behaviors')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  behaviors(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Query() query: ReportTreeQueryDto,
  ) {
    return this.tree(projectId, runId, 'behaviors', query);
  }

  @Get('packages')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  packages(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Query() query: ReportTreeQueryDto,
  ) {
    return this.tree(projectId, runId, 'packages', query);
  }

  @Get('timeline')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  timeline(@Query('build') _build?: string) {
    return { data: { deferred: true }, meta: {} };
  }

  @Get('categories')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  categories(@Query('build') _build?: string) {
    return { data: { deferred: true }, meta: {} };
  }

  @Get('scenarios/:scenarioUuid')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  scenario(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Param('scenarioUuid') scenarioUuid: string,
    @Query('build', ParseIntPipe) build: number,
    @Query('attempt') attempt?: string,
  ) {
    return this.service.getScenarioDetail(projectId, runId, build, scenarioUuid, attempt);
  }

  @Get('attachments/:attachmentId')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  async attachment(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Param('attachmentId') attachmentId: string,
    @Query('inline') inline: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const mode = inline === '1' || inline === 'true' ? 'inline' : 'download';
    const file = await this.service.getAttachmentFile(projectId, runId, attachmentId, mode);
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

  private tree(projectId: number, runId: number, view: TestRunReportTreeView, query: ReportTreeQueryDto) {
    const build = Number(query.build);
    return this.service.getTree(projectId, runId, build, view, {
      q: query.q,
      outcome: query.outcome as AllureReportOutcome | undefined,
      tag: query.tag,
      sort: query.sort,
      offset: query.offset,
      limit: query.limit,
    });
  }
}
