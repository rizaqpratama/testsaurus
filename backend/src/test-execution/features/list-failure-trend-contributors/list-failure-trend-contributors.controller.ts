import { Controller, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { ListFailureTrendContributorsUseCase } from './list-failure-trend-contributors.use-case';

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class ListFailureTrendContributorsController {
  constructor(
    private readonly operation: ListFailureTrendContributorsUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Get('dashboard/failure-trends/contributors')
  @ApiOperation({ operationId: 'DashboardsController_failureContributors', summary: undefined })
  async failureContributors(
    @Param('projectId', ParseIntPipe) p: number, @Req() req: DashboardRequest,
    @Query('from') from: string, @Query('to') to: string,
    @Query('day') day?: string, @Query('scenarioKey') scenarioKey?: string,
    @Query('page') page = '1', @Query('limit') limit = '20',
  ) {
    const access = await this.policy.resolve(req, p);
    return this.operation.execute({ projectId: p, access, from, to, day, scenarioKey, page, limit });
  }
}
