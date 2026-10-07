import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { DashboardsController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';
import { DashboardAccessPolicy } from './dashboard-access.policy';
import { WidgetRegistry } from './widget.registry';
@Module({
  imports: [UsersModule],
  controllers: [DashboardsController],
  providers: [DashboardsService, DashboardAccessPolicy, WidgetRegistry],
  exports: [WidgetRegistry, DashboardAccessPolicy],
})
export class DashboardsModule {}
