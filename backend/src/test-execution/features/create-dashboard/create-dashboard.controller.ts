import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import {
  DashboardAccessPolicy,
  DashboardRequest,
} from '../../domain/dashboards/dashboard-access.policy';
import { CreateDashboardUseCase } from './create-dashboard.use-case';

class CreateDashboardDto {
  @IsString() @MaxLength(80) name: string;
  @IsOptional() @IsInt() @Min(1) sourceDashboardId?: number;
}

@ApiTags('Project dashboards')
@Controller('projects/:projectId')
export class CreateDashboardController {
  constructor(
    private readonly operation: CreateDashboardUseCase,
    private readonly policy: DashboardAccessPolicy,
  ) {}

  @Post('dashboards')
  @ApiOperation({
    operationId: 'DashboardsController_create',
    summary:
      'Create a private dashboard; optionally copy an accessible dashboard',
  })
  async create(
    @Param('projectId', ParseIntPipe) p: number,
    @Req() req: DashboardRequest,
    @Body() dto: CreateDashboardDto,
  ) {
    return this.operation.execute({
      projectId: p,
      access: await this.policy.resolve(req, p),
      name: dto.name,
      sourceDashboardId: dto.sourceDashboardId,
    });
  }
}
