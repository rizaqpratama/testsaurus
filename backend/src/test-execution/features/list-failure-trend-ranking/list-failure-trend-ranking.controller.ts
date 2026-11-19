import { Controller, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { ListFailureTrendRankingUseCase } from './list-failure-trend-ranking.use-case';

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class ListFailureTrendRankingController {
  constructor(
    private readonly operation: ListFailureTrendRankingUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Get('dashboard/failure-trends/ranking')
  @ApiOperation({ operationId: 'DashboardsController_failureRanking', summary: undefined })
  async failureRanking(
    @Param('projectId', ParseIntPipe) p: number, @Req() req: DashboardRequest,
    @Query('from') from: string, @Query('to') to: string,
    @Query('sortBy') sortBy = 'failure_count', @Query('page') page = '1', @Query('limit') limit = '20',
  ) {
    const access = await this.policy.resolve(req, p);
    return this.operation.execute({ projectId: p, access, from, to, sortBy, page, limit });
  }
}
