import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DashboardWidget } from '@testsaurus/shared';
import { IsArray } from 'class-validator';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { GetDashboardWidgetDataUseCase } from './get-dashboard-widget-data.use-case';

class BatchDto {
  @IsArray() widgets: DashboardWidget[];
}

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class GetDashboardWidgetDataController {
  constructor(
    private readonly operation: GetDashboardWidgetDataUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Post('dashboard/widgets/data')
  @ApiOperation({ operationId: 'DashboardsController_batch', summary: undefined })
  async batch(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
    @Body() dto: BatchDto,
  ) {
    return this.operation.execute({
      projectId: p,
      access: await this.policy.resolve(req, p),
      widgets: dto.widgets,
    });
  }
}
