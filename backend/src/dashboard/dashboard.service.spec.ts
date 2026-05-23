import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Dashboard } from './dashboard.entity';
import { DashboardWidget } from './dashboard-widget.entity';
import { DashboardService } from './dashboard.service';
import { getMetricDefinition, isWidgetTypeAllowed, getAllMetricKeys } from './metricRegistry';

const makeMockRepo = () => ({
  find: vi.fn(),
  findOne: vi.fn(),
  save: vi.fn(),
  delete: vi.fn(),
  create: vi.fn((d: any) => ({ ...d })),
  remove: vi.fn(),
});

describe('metricRegistry', () => {
  it('rejects invalid metric key', () => {
    expect(getMetricDefinition('invalid_metric' as any)).toBeUndefined();
  });

  it('rejects unsupported widget type for a metric', () => {
    expect(isWidgetTypeAllowed('test_case_count', 'donut_chart')).toBe(false);
    expect(isWidgetTypeAllowed('automation_status_distribution', 'metric_card')).toBe(false);
  });

  it('accepts valid metric+widget combinations', () => {
    expect(isWidgetTypeAllowed('test_case_count', 'metric_card')).toBe(true);
    expect(isWidgetTypeAllowed('automation_status_distribution', 'donut_chart')).toBe(true);
    expect(isWidgetTypeAllowed('upcoming_sprint_impact', 'table')).toBe(true);
  });

  it('contains all 7 metric keys', () => {
    const keys = getAllMetricKeys();
    expect(keys).toContain('test_case_count');
    expect(keys).toContain('automation_status_distribution');
    expect(keys).toContain('unmaintained_test_case_count');
    expect(keys).toContain('coverage_gap_count');
    expect(keys).toContain('test_cases_by_module');
    expect(keys).toContain('upcoming_sprint_impact');
    expect(keys).toContain('top_failed_search_queries');
    expect(keys).toHaveLength(7);
  });
});

describe('DashboardService', () => {
  let service: DashboardService;
  let dashboardRepo: ReturnType<typeof makeMockRepo>;
  let widgetRepo: ReturnType<typeof makeMockRepo>;
  let userId: string;

  beforeEach(async () => {
    vi.resetAllMocks();
    dashboardRepo = makeMockRepo();
    widgetRepo = makeMockRepo();
    userId = 'test-user-uuid';

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: getRepositoryToken(Dashboard), useValue: dashboardRepo },
        { provide: getRepositoryToken(DashboardWidget), useValue: widgetRepo },
      ],
    }).compile();

    service = module.get<DashboardService>(DashboardService);
  });

  describe('getOrCreateDefaultDashboard', () => {
    it('creates a dashboard with exactly 7 default widgets', async () => {
      dashboardRepo.findOne.mockResolvedValue(null);
      dashboardRepo.create.mockImplementation((d: any) => ({
        ...d,
        id: 'dash-1',
        createdAt: new Date(),
        updatedAt: new Date(),
      }));
      dashboardRepo.save.mockImplementation(async (d: any) => ({
        ...d,
        id: d.id || 'dash-1',
        createdAt: new Date(),
        updatedAt: new Date(),
      }));
      widgetRepo.create.mockImplementation((d: any) => ({ ...d }));
      widgetRepo.save.mockImplementation(async (widgets: any[]) =>
        widgets.map((w, i) => ({ ...w, id: w.id || `w-${i}` })),
      );

      const result = await service.getOrCreateDefaultDashboard(userId);
      expect(result.dashboard.widgets).toHaveLength(7);
    });

    it('sets isDefault=true on newly created dashboard', async () => {
      dashboardRepo.findOne.mockResolvedValue(null);
      dashboardRepo.create.mockImplementation((d: any) => ({
        ...d,
        id: 'dash-1',
        createdAt: new Date(),
        updatedAt: new Date(),
      }));
      dashboardRepo.save.mockImplementation(async (d: any) => ({
        ...d,
        id: 'dash-1',
        createdAt: new Date(),
        updatedAt: new Date(),
      }));
      widgetRepo.create.mockImplementation((d: any) => ({ ...d }));
      widgetRepo.save.mockImplementation(async (widgets: any[]) =>
        widgets.map((w, i) => ({ ...w, id: w.id || `w-${i}` })),
      );

      const result = await service.getOrCreateDefaultDashboard(userId);
      expect(result.dashboard.isDefault).toBe(true);
    });

    it('returns existing dashboard on subsequent calls', async () => {
      const existingDashboard = {
        id: 'dash-existing',
        userId,
        name: 'Default Dashboard',
        isDefault: true,
        widgets: [
          { id: 'w1', dashboardId: 'dash-existing', widgetType: 'metric_card', title: 'Total Test Cases', config: { metric: 'test_case_count', filters: {} }, layout: { i: 'w1', x: 0, y: 0, w: 3, h: 2 }, enabled: true },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      dashboardRepo.findOne.mockResolvedValue(existingDashboard);

      const first = await service.getOrCreateDefaultDashboard(userId);
      const second = await service.getOrCreateDefaultDashboard(userId);
      expect(first.dashboard.id).toBe('dash-existing');
      expect(second.dashboard.id).toBe('dash-existing');
      expect(first.dashboard.id).toBe(second.dashboard.id);
    });
  });

  describe('fetchWidgetData', () => {
    it('returns partial results when one widget fails', async () => {
      const results = await service.fetchWidgetData(userId, {
        widgets: [
          { id: 'w1', widgetType: 'metric_card', config: { metric: 'test_case_count' } } as any,
          { id: 'w2', widgetType: 'donut_chart', config: { metric: 'invalid_metric' as any } } as any,
          { id: 'w3', widgetType: 'metric_card', config: { metric: 'unmaintained_test_case_count' } } as any,
        ],
      });

      expect(Object.keys(results.results)).toHaveLength(2);
      expect(results.errors?.['w2']).toBeDefined();
    });

    it('does not throw when metric key is invalid', async () => {
      const results = await service.fetchWidgetData(userId, {
        widgets: [
          { id: 'w1', widgetType: 'metric_card', config: { metric: 'invalid_metric' as any } } as any,
        ],
      });
      expect(results.errors?.['w1']).toBeDefined();
      expect(results.results['w1']).toBeUndefined();
    });
  });

  describe('updateDashboard', () => {
    it('throws 403 when updating another user dashboard', async () => {
      const victimDashboard = {
        id: 'dash-victim',
        userId: 'victim-user-id',
        name: 'Default Dashboard',
        isDefault: true,
        widgets: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      dashboardRepo.findOne.mockResolvedValue(victimDashboard);

      await expect(
        service.updateDashboard('attacker-user-id', {
          dashboardId: 'dash-victim',
          widgets: [],
        } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows updating own dashboard', async () => {
      const dashboard = {
        id: 'dash-1',
        userId,
        name: 'Default Dashboard',
        isDefault: true,
        widgets: [
          { id: 'w1', dashboardId: 'dash-1', widgetType: 'metric_card', title: 'Total Test Cases', config: { metric: 'test_case_count', filters: {} }, layout: { i: 'w1', x: 0, y: 0, w: 3, h: 2 }, enabled: true },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      dashboardRepo.findOne.mockResolvedValue(dashboard);
      widgetRepo.delete.mockResolvedValue({ affected: 1 });
      widgetRepo.create.mockImplementation((d: any) => ({ ...d }));
      widgetRepo.save.mockImplementation(async (widgets: any[]) =>
        widgets.map((w) => ({ ...w })),
      );

      const result = await service.updateDashboard(userId, {
        dashboardId: 'dash-1',
        widgets: [
          { id: 'w1', title: 'Total Test Cases (edited)', widgetType: 'metric_card', config: { metric: 'test_case_count', filters: {} }, layout: { i: 'w1', x: 0, y: 0, w: 3, h: 2 }, enabled: true },
        ],
      } as any);
      expect(result.dashboard.widgets[0].title).toContain('(edited)');
    });
  });
});