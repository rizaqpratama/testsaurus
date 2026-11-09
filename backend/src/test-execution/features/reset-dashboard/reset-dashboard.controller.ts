import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsInt, Min } from 'class-validator';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { ResetDashboardUseCase } from './reset-dashboard.use-case';

class RevisionDto {
  @IsInt() @Min(1) expectedRevision: number;
}

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class ResetDashboardController {
  constructor(
    private readonly operation: ResetDashboardUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Post('dashboards/:dashboardId/reset')
  @ApiOperation({ operationId: 'DashboardsController_reset', summary: undefined })
  async reset(
    @Param('projectId', ParseIntPipe) p: number,
    @Param('dashboardId', ParseIntPipe) id: number,
    @Req() req: DashboardRequest,
    @Body() dto: RevisionDto,
  ) {
    return this.operation.execute({
      projectId: p,
      id,
      access: await this.policy.resolve(req, p),
      expectedRevision: dto.expectedRevision,
    });
  }
}
