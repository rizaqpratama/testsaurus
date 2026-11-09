import { Controller, Get, Param, ParseIntPipe, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { ListDashboardWidgetCatalogUseCase } from './list-dashboard-widget-catalog.use-case';

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class ListDashboardWidgetCatalogController {
  constructor(
    private readonly operation: ListDashboardWidgetCatalogUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Get('dashboard/widget-catalog')
  @ApiOperation({ operationId: 'DashboardsController_catalog', summary: undefined })
  async catalog(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
  ) {
    return this.operation.execute({ access: await this.policy.resolve(req, p) });
  }
}
