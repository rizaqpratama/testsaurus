import { Controller, Get, Put, Post, Body, Req } from '@nestjs/common';
import { DashboardService } from './dashboard.service';
import { PutDashboardDto } from './dto/put-dashboard.dto';
import { GetWidgetDataDto } from './dto/get-widget-data.dto';
import { User } from '../users/user.entity';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Get()
  async getDashboard(@Req() req: { user: User }) {
    return this.service.getOrCreateDefaultDashboard(String(req.user.id));
  }

  @Put()
  async putDashboard(@Req() req: { user: User }, @Body() dto: PutDashboardDto) {
    return this.service.updateDashboard(String(req.user.id), dto);
  }

  @Post('widgets/data')
  async getWidgetData(@Req() req: { user: User }, @Body() dto: GetWidgetDataDto) {
    return this.service.fetchWidgetData(String(req.user.id), dto);
  }

  @Get('widget-catalog')
  async getWidgetCatalog() {
    return this.service.getWidgetCatalog();
  }

  @Post('reset')
  async resetDashboard(@Req() req: { user: User }) {
    return this.service.resetDashboard(String(req.user.id));
  }
}