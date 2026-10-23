import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { AllureOutcome, RegenerateTestRunReport, ReportScenarioFilters } from '@testsaurus/shared';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { TestRunReportsService } from './test-run-reports.service';

type QueryValue = string | string[] | undefined;
type ScenarioQuery = {
  build?: QueryValue;
  generation?: QueryValue;
  q?: QueryValue;
  outcome?: QueryValue;
  suite?: QueryValue;
  tags?: QueryValue;
  tag?: QueryValue;
  sort?: QueryValue;
  page?: QueryValue;
  limit?: QueryValue;
};

const ALLOWED_OUTCOMES: AllureOutcome[] = ['passed', 'failed', 'broken', 'skipped', 'unknown'];

@Controller('projects/:projectId/test-runs/:runId/reports')
export class TestRunReportsController {
  constructor(private readonly reports: TestRunReportsService) {}

  @Get()
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  overview(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Query('build') build?: string,
  ) {
    return this.reports.getOverview(projectId, runId, this.optionalBuild(build));
  }

  @Get('scenarios')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  scenarioList(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Query() query: ScenarioQuery,
  ) {
    const filters: ReportScenarioFilters = {
      build: this.requiredBuild(query.build),
      generation: this.one(query.generation, 'generation'),
      q: this.optionalString(query.q),
      outcome: this.outcomes(query.outcome),
      suite: this.optionalString(query.suite),
      tags: this.list(query.tags ?? query.tag),
      sort: this.optionalString(query.sort) as ReportScenarioFilters['sort'],
      page: this.optionalNumber(query.page, 'page'),
      limit: this.optionalNumber(query.limit, 'limit'),
    };
    return this.reports.getScenarioPage(projectId, runId, filters);
  }

  @Get('scenarios/:scenarioId')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  scenarioDetail(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Param('scenarioId') scenarioId: string,
    @Query('build') build?: string,
    @Query('generation') generation?: string,
  ) {
    return this.reports.getScenarioDetail(
      projectId,
      runId,
      this.requiredBuild(build),
      this.one(generation, 'generation'),
      scenarioId,
    );
  }

  @Get('attachments/:attachmentId')
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  async attachment(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Param('attachmentId') attachmentId: string,
    @Query('build') build: string | undefined,
    @Query('generation') generation: string | undefined,
    @Res() response: Response,
  ): Promise<void> {
    const file = await this.reports.getAttachment(
      projectId,
      runId,
      this.requiredBuild(build),
      this.one(generation, 'generation'),
      attachmentId,
    );
    const disposition = file.inline ? 'inline' : 'attachment';
    const encoded = encodeURIComponent(file.filename).replace(/['()]/g, (char) => '%' + char.charCodeAt(0).toString(16));
    response
      .status(HttpStatus.OK)
      .set({
        'Content-Type': file.contentType,
        'Content-Length': String(file.buffer.length),
        'Content-Disposition': disposition + "; filename*=UTF-8''" + encoded,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Frame-Options': 'DENY',
      })
      .send(file.buffer);
  }

  @Post('regenerate')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  regenerate(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('runId', ParseIntPipe) runId: number,
    @Body() body: RegenerateTestRunReport,
  ) {
    if (!body || typeof body !== 'object') throw new BadRequestException('A regeneration request is required.');
    return this.reports.regenerate(projectId, runId, body);
  }

  private optionalBuild(value?: string): number | undefined {
    if (value === undefined) return undefined;
    return this.requiredBuild(value);
  }

  private requiredBuild(value: QueryValue): number {
    const selected = this.one(value, 'build');
    if (!/^\d+$/.test(selected)) throw new BadRequestException('build must be a positive integer.');
    const build = Number(selected);
    if (!Number.isSafeInteger(build) || build < 1) throw new BadRequestException('build must be a positive integer.');
    return build;
  }

  private optionalNumber(value: QueryValue, name: string): number | undefined {
    if (value === undefined) return undefined;
    const selected = this.one(value, name);
    if (!/^\d+$/.test(selected)) throw new BadRequestException(name + ' must be a positive integer.');
    const parsed = Number(selected);
    if (!Number.isSafeInteger(parsed) || parsed < 1) throw new BadRequestException(name + ' must be a positive integer.');
    return parsed;
  }

  private one(value: QueryValue, name: string): string {
    if (Array.isArray(value) || typeof value !== 'string' || !value.trim()) {
      throw new BadRequestException(name + ' is required and must be a single value.');
    }
    return value.trim();
  }

  private optionalString(value: QueryValue): string | undefined {
    if (value === undefined) return undefined;
    return this.one(value, 'query parameter');
  }

  private list(value: QueryValue): string[] | undefined {
    if (value === undefined) return undefined;
    const values = Array.isArray(value) ? value : [value];
    return values.flatMap((entry) => entry.split(',')).map((entry) => entry.trim()).filter(Boolean).slice(0, 30);
  }

  private outcomes(value: QueryValue): AllureOutcome[] | undefined {
    const values = this.list(value);
    if (!values) return undefined;
    if (values.some((entry) => !ALLOWED_OUTCOMES.includes(entry as AllureOutcome))) {
      throw new BadRequestException('outcome contains an unsupported report status.');
    }
    return [...new Set(values as AllureOutcome[])];
  }
}
