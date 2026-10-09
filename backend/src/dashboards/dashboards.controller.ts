import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
  MaxLength,
} from 'class-validator';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DashboardWidget } from '@testsaurus/shared';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from './dashboard-access.policy';
import { DashboardsService } from './dashboards.service';
import { WidgetRegistry } from './widget.registry';
import { TestCaseHealthService, parseHealthConfig } from './metrics/test-case-health.service';
import { ForbiddenException } from '@nestjs/common';
import { Scope } from '../common/scopes';
import type { TestCaseHealthState } from '@testsaurus/shared';
import { FailureTrendsService } from './metrics/failure-trends.service';
import type { ExecutionPeriod } from '@testsaurus/shared';
class CreateDashboardDto {
  @IsString() @MaxLength(80) name: string;
  @IsOptional() @IsInt() @Min(1) sourceDashboardId?: number;
}
class RevisionDto {
  @IsInt() @Min(1) expectedRevision: number;
}
class SaveDashboardDto extends RevisionDto {
  @IsString() @MaxLength(80) name: string;
  @IsArray() widgets: DashboardWidget[];
}
class PreferenceDto {
  @IsInt() @Min(1) dashboardId: number;
}
class BatchDto {
  @IsArray() widgets: DashboardWidget[];
}
@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class DashboardsController {
  constructor(
    private readonly service: DashboardsService,
    private readonly policy: DashboardAccessPolicy,
    private readonly registry: WidgetRegistry,
    private readonly health: TestCaseHealthService,
    private readonly trends: FailureTrendsService,
  ) {}
  @Get('dashboards')
  @ApiOperation({
    summary:
      'List the shared default and caller-owned dashboards, with remembered selection',
  })
  async list(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
  ) {
    return this.service.list(p, await this.policy.resolve(req, p));
  }
  @Post('dashboards')
  @ApiOperation({
    summary:
      'Create a private dashboard; optionally copy an accessible dashboard',
  })
  async create(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
    @Body() dto: CreateDashboardDto,
  ) {
    return this.service.create(
      p,
      await this.policy.resolve(req, p),
      dto.name,
      dto.sourceDashboardId,
    );
  }
  @Get('dashboards/:dashboardId')
  async get(
    @Param('projectId', ParseIntPipe) p: number,
    @Param('dashboardId', ParseIntPipe) id: number,
    @Req() req: DashboardRequest,
  ) {
    return this.service.get(p, id, await this.policy.resolve(req, p));
  }
  @Put('dashboards/:dashboardId')
  @ApiOperation({
    summary: 'Atomically save name and widgets; stale revisions return 409',
  })
  async save(
    @Param('projectId', ParseIntPipe) p: number,
    @Param('dashboardId', ParseIntPipe) id: number,
    @Req() req: DashboardRequest,
    @Body() dto: SaveDashboardDto,
  ) {
    return this.service.save(p, id, await this.policy.resolve(req, p), dto);
  }
  @Delete('dashboards/:dashboardId')
  async remove(
    @Param('projectId', ParseIntPipe) p: number,
    @Param('dashboardId', ParseIntPipe) id: number,
    @Req() req: DashboardRequest,
    @Query('expectedRevision', ParseIntPipe) revision: number,
  ) {
    return this.service.remove(
      p,
      id,
      await this.policy.resolve(req, p),
      revision,
    );
  }
  @Post('dashboards/:dashboardId/reset')
  async reset(
    @Param('projectId', ParseIntPipe) p: number,
    @Param('dashboardId', ParseIntPipe) id: number,
    @Req() req: DashboardRequest,
    @Body() dto: RevisionDto,
  ) {
    return this.service.save(
      p,
      id,
      await this.policy.resolve(req, p),
      { ...dto, name: '', widgets: [] },
      true,
    );
  }
  @Put('dashboard-preference')
  async select(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
    @Body() dto: PreferenceDto,
  ) {
    return this.service.select(
      p,
      dto.dashboardId,
      await this.policy.resolve(req, p),
    );
  }
  @Get('dashboard/widget-catalog')
  async catalog(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
  ) {
    return this.registry.catalog(await this.policy.resolve(req, p));
  }
  @Post('dashboard/widgets/data')
  async batch(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
    @Body() dto: BatchDto,
  ) {
    return this.registry.batch(
      dto.widgets,
      p,
      await this.policy.resolve(req, p),
    );
  }

  @Get('dashboard/test-case-health/scenarios')
  async healthScenarios(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
    @Query('state') state: TestCaseHealthState,
    @Query('search') search = '',
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('historyWindowSize') historyWindowSize = '10',
    @Query('recencyDays') recencyDays = '30',
    @Query('evaluatedAt') evaluatedAt?: string,
  ) {
    const access = await this.policy.resolve(req, p);
    if (!this.policy.permits(access, [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]))
      throw new ForbiddenException('Test Case Health requires test case and test run access');
    const config = parseHealthConfig({ historyWindowSize: Number(historyWindowSize), recencyDays: Number(recencyDays) });
    return this.health.page(p, config, state, search, Number(page), Number(limit), evaluatedAt);
  }

  private async requireFailureTrendAccess(req: DashboardRequest, projectId: number) {
    const access = await this.policy.resolve(req, projectId);
    if (!this.policy.permits(access, [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]))
      throw new ForbiddenException('Failure Trends requires test case and test run access');
  }

  @Get('dashboard/failure-trends/ranking')
  async failureRanking(
    @Param('projectId', ParseIntPipe) p: number, @Req() req: DashboardRequest,
    @Query('from') from: string, @Query('to') to: string,
    @Query('sortBy') sortBy = 'failure_count', @Query('page') page = '1', @Query('limit') limit = '20',
  ) {
    await this.requireFailureTrendAccess(req, p);
    return this.trends.ranking(p, { kind: 'custom', from, to } as ExecutionPeriod, sortBy as 'failure_count' | 'failure_percentage', Number(page), Number(limit));
  }

  @Get('dashboard/failure-trends/contributors')
  async failureContributors(
    @Param('projectId', ParseIntPipe) p: number, @Req() req: DashboardRequest,
    @Query('from') from: string, @Query('to') to: string,
    @Query('day') day?: string, @Query('scenarioKey') scenarioKey?: string,
    @Query('page') page = '1', @Query('limit') limit = '20',
  ) {
    await this.requireFailureTrendAccess(req, p);
    return this.trends.contributors(p, { from, to }, day ?? null, scenarioKey ?? null, Number(page), Number(limit));
  }
}
