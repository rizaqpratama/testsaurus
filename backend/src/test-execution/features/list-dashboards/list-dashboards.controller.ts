import { Controller, Get, Param, ParseIntPipe, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { ListDashboardsUseCase } from './list-dashboards.use-case';

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class ListDashboardsController {
  constructor(
    private readonly operation: ListDashboardsUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Get('dashboards')
  @ApiOperation({
    operationId: 'DashboardsController_list',
    summary:
      'List the shared default and caller-owned dashboards, with remembered selection',
  })
  async list(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
  ) {
    return this.operation.execute({ projectId: p, access: await this.policy.resolve(req, p) });
  }
}
