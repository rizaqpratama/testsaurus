import { Body, Controller, Param, ParseIntPipe, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DashboardWidget } from '@testsaurus/shared';
import { IsArray, IsInt, IsString, MaxLength, Min } from 'class-validator';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { SaveDashboardUseCase } from './save-dashboard.use-case';

class SaveDashboardDto {
  @IsString() @MaxLength(80) name: string;
  @IsArray() widgets: DashboardWidget[];
  @IsInt() @Min(1) expectedRevision: number;
}

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class SaveDashboardController {
  constructor(
    private readonly operation: SaveDashboardUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Put('dashboards/:dashboardId')
  @ApiOperation({
    operationId: 'DashboardsController_save',
    summary: 'Atomically save name and widgets; stale revisions return 409',
  })
  async save(
    @Param('projectId', ParseIntPipe) p: number,
    @Param('dashboardId', ParseIntPipe) id: number,
    @Req() req: DashboardRequest,
    @Body() dto: SaveDashboardDto,
  ) {
    return this.operation.execute({ projectId: p, id, access: await this.policy.resolve(req, p), changes: dto });
  }
}
