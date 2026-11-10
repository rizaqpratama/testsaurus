import { Controller, Get, Param, ParseIntPipe, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { GetDashboardUseCase } from './get-dashboard.use-case';

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class GetDashboardController {
  constructor(
    private readonly operation: GetDashboardUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Get('dashboards/:dashboardId')
  @ApiOperation({ operationId: 'DashboardsController_get', summary: undefined })
  async get(
    @Param('projectId', ParseIntPipe) p: number,
    @Param('dashboardId', ParseIntPipe) id: number,
    @Req() req: DashboardRequest,
  ) {
    return this.operation.execute({ projectId: p, id, access: await this.policy.resolve(req, p) });
  }
}
