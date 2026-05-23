import { Injectable, ForbiddenException, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Dashboard } from './dashboard.entity';
import { DashboardWidget } from './dashboard-widget.entity';
import { PutDashboardDto } from './dto/put-dashboard.dto';
import { GetWidgetDataDto } from './dto/get-widget-data.dto';
import {
  MetricKey,
  WidgetType,
  Dashboard as DashboardType,
  DashboardWidget as DashboardWidgetType,
  DashboardWidgetConfig,
  DashboardLayoutItem,
  GetWidgetDataResponse,
  GetDashboardResponse,
  PutDashboardResponse,
  GetWidgetCatalogResponse,
} from '@testsaurus/shared';
import { metricRegistry, getMetricDefinition, isWidgetTypeAllowed } from './metricRegistry';
import { widgetCatalog } from './widgetCatalog';
import { MetricHandlerContext } from './types';

const DEFAULT_WIDGETS: Array<{
  title: string;
  widgetType: WidgetType;
  metric: MetricKey;
  layout: DashboardLayoutItem;
}> = [
  { title: 'Total Test Cases', widgetType: 'metric_card', metric: 'test_case_count', layout: { i: 'w1', x: 0, y: 0, w: 3, h: 2 } },
  { title: 'Automation Coverage', widgetType: 'donut_chart', metric: 'automation_status_distribution', layout: { i: 'w2', x: 3, y: 0, w: 3, h: 3 } },
  { title: 'Unmaintained Test Cases', widgetType: 'metric_card', metric: 'unmaintained_test_case_count', layout: { i: 'w3', x: 6, y: 0, w: 3, h: 2 } },
  { title: 'Coverage Gaps', widgetType: 'metric_card', metric: 'coverage_gap_count', layout: { i: 'w4', x: 9, y: 0, w: 3, h: 2 } },
  { title: 'Test Cases by Module', widgetType: 'bar_chart', metric: 'test_cases_by_module', layout: { i: 'w5', x: 0, y: 3, w: 6, h: 4 } },
  { title: 'Upcoming Sprint Impact', widgetType: 'table', metric: 'upcoming_sprint_impact', layout: { i: 'w6', x: 6, y: 3, w: 6, h: 4 } },
  { title: 'Top Failed Search Queries', widgetType: 'table', metric: 'top_failed_search_queries', layout: { i: 'w7', x: 0, y: 7, w: 6, h: 4 } },
];

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Dashboard)
    private readonly dashboardRepo: Repository<Dashboard>,
    @InjectRepository(DashboardWidget)
    private readonly widgetRepo: Repository<DashboardWidget>,
  ) {}

  async getOrCreateDefaultDashboard(userId: string): Promise<GetDashboardResponse> {
    let dashboard = await this.dashboardRepo.findOne({
      where: { userId, isDefault: true },
      relations: ['widgets'],
    });

    if (!dashboard) {
      dashboard = await this.createDefaultDashboard(userId);
    }

    return { dashboard: this.toPlainDashboard(dashboard) };
  }

  private async createDefaultDashboardEntity(userId: string): Promise<Dashboard> {
    const dashboard = this.dashboardRepo.create({
      userId,
      name: 'Default Dashboard',
      isDefault: true,
    });
    return this.dashboardRepo.save(dashboard);
  }

  private async createDefaultDashboard(userId: string): Promise<Dashboard> {
    const dashboard = await this.createDefaultDashboardEntity(userId);
    const widgets = DEFAULT_WIDGETS.map((w) =>
      this.widgetRepo.create({
        dashboardId: dashboard.id,
        title: w.title,
        widgetType: w.widgetType,
        config: { metric: w.metric, filters: {} },
        layout: w.layout,
        enabled: true,
      }),
    );
    dashboard.widgets = await this.widgetRepo.save(widgets);
    return dashboard;
  }

  async updateDashboard(userId: string, dto: PutDashboardDto): Promise<PutDashboardResponse> {
    const dashboard = await this.dashboardRepo.findOne({
      where: { id: dto.dashboardId },
      relations: ['widgets'],
    });

    if (!dashboard) {
      throw new NotFoundException(`Dashboard ${dto.dashboardId} not found`);
    }

    if (dashboard.userId !== userId) {
      throw new ForbiddenException('You do not own this dashboard');
    }

    for (const widget of dto.widgets) {
      if (!getMetricDefinition(widget.config.metric)) {
        throw new NotFoundException(`Invalid metric key: ${widget.config.metric}`);
      }
      if (!isWidgetTypeAllowed(widget.config.metric, widget.widgetType)) {
        throw new ForbiddenException(
          `Widget type ${widget.widgetType} is not allowed for metric ${widget.config.metric}`,
        );
      }
    }

    await this.widgetRepo.delete({ dashboardId: dashboard.id });

    const newWidgets = dto.widgets.map((w) =>
      this.widgetRepo.create({
        id: w.id,
        dashboardId: dashboard.id,
        title: w.title,
        widgetType: w.widgetType,
        config: w.config as unknown as Record<string, unknown>,
        layout: w.layout as unknown as Record<string, unknown>,
        enabled: w.enabled,
      }),
    );
    const savedWidgets = await this.widgetRepo.save(newWidgets);

    dashboard.widgets = savedWidgets;
    return { dashboard: this.toPlainDashboard(dashboard) };
  }

  async fetchWidgetData(
    userId: string,
    dto: GetWidgetDataDto,
  ): Promise<GetWidgetDataResponse> {
    const ctx: MetricHandlerContext = { userId };
    const results: Record<string, any> = {};
    const errors: Record<string, string> = {};

    for (const widget of dto.widgets) {
      try {
        const definition = getMetricDefinition(widget.config.metric as MetricKey);
        if (!definition) {
          errors[widget.id] = `Unknown metric: ${widget.config.metric}`;
          continue;
        }
        const data = await definition.handler(ctx, {
          widgetType: widget.widgetType as WidgetType,
          filters: widget.config.filters,
        });
        results[widget.id] = data;
      } catch (err: any) {
        errors[widget.id] = err?.message || 'Unknown error';
      }
    }

    return {
      results,
      errors: Object.keys(errors).length > 0 ? errors : undefined,
    };
  }

  async getWidgetCatalog(): Promise<GetWidgetCatalogResponse> {
    return { categories: widgetCatalog };
  }

  async resetDashboard(userId: string): Promise<GetDashboardResponse> {
    const dashboard = await this.dashboardRepo.findOne({
      where: { userId, isDefault: true },
      relations: ['widgets'],
    });

    if (!dashboard) {
      return this.getOrCreateDefaultDashboard(userId);
    }

    await this.widgetRepo.delete({ dashboardId: dashboard.id });

    const widgets = DEFAULT_WIDGETS.map((w) =>
      this.widgetRepo.create({
        dashboardId: dashboard.id,
        title: w.title,
        widgetType: w.widgetType,
        config: { metric: w.metric, filters: {} },
        layout: w.layout,
        enabled: true,
      }),
    );
    dashboard.widgets = await this.widgetRepo.save(widgets);

    return { dashboard: this.toPlainDashboard(dashboard) };
  }

  private toPlainDashboard(entity: Dashboard): DashboardType {
    return {
      id: entity.id,
      name: entity.name,
      isDefault: entity.isDefault,
      widgets: (entity.widgets || []).map((w): DashboardWidgetType => ({
        id: w.id,
        dashboardId: w.dashboardId,
        widgetType: w.widgetType as WidgetType,
        title: w.title,
        config: w.config as DashboardWidgetConfig,
        layout: w.layout as DashboardLayoutItem,
        enabled: w.enabled,
      })),
    };
  }
}