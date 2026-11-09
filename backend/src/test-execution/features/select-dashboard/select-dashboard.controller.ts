import { Body, Controller, Param, ParseIntPipe, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { SelectDashboardUseCase } from './select-dashboard.use-case';

class PreferenceDto {
  @IsInt() @Min(1) dashboardId: number;
}

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class SelectDashboardController {
  constructor(
    private readonly operation: SelectDashboardUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Put('dashboard-preference')
  @ApiOperation({ operationId: 'DashboardsController_select', summary: undefined })
  async select(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
    @Body() dto: PreferenceDto,
  ) {
    return this.operation.execute({
      projectId: p,
      id: dto.dashboardId,
      access: await this.policy.resolve(req, p),
    });
  }
}
