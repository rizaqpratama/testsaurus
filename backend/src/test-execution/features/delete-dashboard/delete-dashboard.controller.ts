import { Controller, Delete, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { DeleteDashboardUseCase } from './delete-dashboard.use-case';

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class DeleteDashboardController {
  constructor(
    private readonly operation: DeleteDashboardUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Delete('dashboards/:dashboardId')
  @ApiOperation({ operationId: 'DashboardsController_remove', summary: undefined })
  async remove(
    @Param('projectId', ParseIntPipe) p: number,
    @Param('dashboardId', ParseIntPipe) id: number,
    @Req() req: DashboardRequest,
    @Query('expectedRevision', ParseIntPipe) revision: number,
  ) {
    return this.operation.execute({
      projectId: p,
      id,
      access: await this.policy.resolve(req, p),
      expectedRevision: revision,
    });
  }
}
