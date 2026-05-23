import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Dashboard } from './dashboard.entity';
import { DashboardWidget } from './dashboard-widget.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Dashboard, DashboardWidget])],
  exports: [TypeOrmModule],
})
export class DashboardModule {}
