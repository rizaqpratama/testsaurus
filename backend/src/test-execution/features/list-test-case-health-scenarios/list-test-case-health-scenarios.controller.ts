import { Controller, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { TestCaseHealthState } from '@testsaurus/shared';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { ListTestCaseHealthScenariosUseCase } from './list-test-case-health-scenarios.use-case';

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class ListTestCaseHealthScenariosController {
  constructor(
    private readonly operation: ListTestCaseHealthScenariosUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Get('dashboard/test-case-health/scenarios')
  @ApiOperation({ operationId: 'DashboardsController_healthScenarios', summary: undefined })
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
    return this.operation.execute({ projectId: p, access, state, search, page, limit, historyWindowSize, recencyDays, evaluatedAt });
  }
}
