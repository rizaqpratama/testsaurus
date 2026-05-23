import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Dashboard } from './dashboard.entity';
import { DashboardWidget } from './dashboard-widget.entity';
import { DashboardService } from './dashboard.service';
import { getMetricDefinition, isWidgetTypeAllowed, getAllMetricKeys } from './metricRegistry';
import { MetricKey } from '@testsaurus/shared';

const makeMockRepo = () => ({
  find: vi.fn(),
  findOne: vi.fn(),
  save: vi.fn(),
  delete: vi.fn(),
  create: vi.fn((d: any) => ({ ...d })),
  remove: vi.fn(),
});

describe('metricRegistry', () => {
  it('getMetricHandler("invalid_metric") returns undefined', () => {
    expect(getMetricDefinition('invalid_metric' as MetricKey)).toBeUndefined();
  });

  it('isWidgetTypeAllowed("test_case_count", "donut_chart") returns false', () => {
    expect(isWidgetTypeAllowed('test_case_count', 'donut_chart')).toBe(false);
  });

  it('isWidgetTypeAllowed("automation_status_distribution", "donut_chart") returns true', () => {
    expect(isWidgetTypeAllowed('automation_status_distribution', 'donut_chart')).toBe(true);
  });

  it('getAllMetricKeys() returns array with all 7 keys', () => {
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
    it('findOneBy returns null → creates new dashboard with 7 widgets', async () => {
      dashboardRepo.findOne.mockResolvedValue(null);
      dashboardRepo.create.mockImplementation((d: any) => ({
        ...d,
        id: 'dash-new',
      }));
      dashboardRepo.save.mockImplementation(async (d: any) => ({
        ...d,
        id: d.id || 'dash-new',
      }));
      widgetRepo.create.mockImplementation((d: any) => ({ ...d }));
      widgetRepo.save.mockImplementation(async (widgets: any[]) =>
        widgets.map((w, i) => ({ ...w, id: `w-${i}` })),
      );

      const result = await service.getOrCreateDefaultDashboard(userId);
      expect(result.dashboard.widgets).toHaveLength(7);
    });

    it('findOneBy returns existing dashboard → returns that same dashboard (no new creation)', async () => {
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

      const result = await service.getOrCreateDefaultDashboard(userId);
      expect(result.dashboard.id).toBe('dash-existing');
      expect(dashboardRepo.save).not.toHaveBeenCalled();
    });

    it('the created dashboard has isDefault = true', async () => {
      dashboardRepo.findOne.mockResolvedValue(null);
      dashboardRepo.create.mockImplementation((d: any) => ({
        ...d,
        id: 'dash-new',
      }));
      dashboardRepo.save.mockImplementation(async (d: any) => ({
        ...d,
        id: d.id || 'dash-new',
      }));
      widgetRepo.create.mockImplementation((d: any) => ({ ...d }));
      widgetRepo.save.mockImplementation(async (widgets: any[]) =>
        widgets.map((w, i) => ({ ...w, id: `w-${i}` })),
      );

      const result = await service.getOrCreateDefaultDashboard(userId);
      expect(result.dashboard.isDefault).toBe(true);
    });
  });

  describe('fetchWidgetData', () => {
    it('one widget throws → results contains others, errors contains the failing widget id', async () => {
      const results = await service.fetchWidgetData(userId, {
        widgets: [
          { id: 'w1', widgetType: 'metric_card', config: { metric: 'test_case_count' } } as any,
          { id: 'w2', widgetType: 'donut_chart', config: { metric: 'invalid_metric' as any } } as any,
          { id: 'w3', widgetType: 'metric_card', config: { metric: 'unmaintained_test_case_count' } } as any,
        ],
      });

      expect(Object.keys(results.results)).toHaveLength(2);
      expect(results.results['w1']).toBeDefined();
      expect(results.results['w3']).toBeDefined();
      expect(results.errors?.['w2']).toBeDefined();
    });

    it('results is a Record<widgetId, WidgetData>', async () => {
      const results = await service.fetchWidgetData(userId, {
        widgets: [
          { id: 'w1', widgetType: 'metric_card', config: { metric: 'test_case_count' } } as any,
        ],
      });

      expect(results.results['w1']).toBeDefined();
      expect(results.results['w1'].type).toBe('metric_card');
    });

    it('errors is a Record<widgetId, string>', async () => {
      const results = await service.fetchWidgetData(userId, {
        widgets: [
          { id: 'w1', widgetType: 'metric_card', config: { metric: 'invalid_metric' as any } } as any,
        ],
      });

      expect(results.errors).toBeDefined();
      expect(typeof results.errors!['w1']).toBe('string');
    });
  });

  describe('updateDashboard', () => {
    it('dashboard.userId !== requestUserId → throws ForbiddenException (403)', async () => {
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

    it('valid update → saves and returns updated dashboard', async () => {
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

    it('invalid widgetType for metric → throws ForbiddenException', async () => {
      const dashboard = {
        id: 'dash-1',
        userId,
        name: 'Default Dashboard',
        isDefault: true,
        widgets: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      dashboardRepo.findOne.mockResolvedValue(dashboard);

      await expect(
        service.updateDashboard(userId, {
          dashboardId: 'dash-1',
          widgets: [
            { id: 'w1', title: 'Bad Widget', widgetType: 'donut_chart' as any, config: { metric: 'test_case_count', filters: {} }, layout: { i: 'w1', x: 0, y: 0, w: 3, h: 2 }, enabled: true },
          ],
        } as any),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('resetDashboard', () => {
    it('after reset, dashboard.widgets.length === 7', async () => {
      const existingDashboard = {
        id: 'dash-1',
        userId,
        name: 'Default Dashboard',
        isDefault: true,
        widgets: [
          { id: 'old-w1', dashboardId: 'dash-1', widgetType: 'metric_card', title: 'Old Widget', config: { metric: 'test_case_count', filters: {} }, layout: { i: 'old-w1', x: 0, y: 0, w: 3, h: 2 }, enabled: true },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      dashboardRepo.findOne.mockResolvedValue(existingDashboard);
      widgetRepo.delete.mockResolvedValue({ affected: 1 });
      widgetRepo.create.mockImplementation((d: any) => ({ ...d }));
      widgetRepo.save.mockImplementation(async (widgets: any[]) =>
        widgets.map((w, i) => ({ ...w, id: `new-w-${i}` })),
      );

      const result = await service.resetDashboard(userId);
      expect(result.dashboard.widgets).toHaveLength(7);
    });

    it('widget ids change (old ids not reused)', async () => {
      const existingDashboard = {
        id: 'dash-1',
        userId,
        name: 'Default Dashboard',
        isDefault: true,
        widgets: [
          { id: 'old-w1', dashboardId: 'dash-1', widgetType: 'metric_card', title: 'Old Widget', config: { metric: 'test_case_count', filters: {} }, layout: { i: 'old-w1', x: 0, y: 0, w: 3, h: 2 }, enabled: true },
        ],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const oldIds = existingDashboard.widgets.map((w: any) => w.id);

      dashboardRepo.findOne.mockResolvedValue(existingDashboard);
      widgetRepo.delete.mockResolvedValue({ affected: 1 });
      widgetRepo.create.mockImplementation((d: any) => ({ ...d }));
      widgetRepo.save.mockImplementation(async (widgets: any[]) =>
        widgets.map((w, i) => ({ ...w, id: `new-w-${i}` })),
      );

      const result = await service.resetDashboard(userId);
      const newIds = result.dashboard.widgets.map((w: any) => w.id);
      for (const oldId of oldIds) {
        expect(newIds).not.toContain(oldId);
      }
    });
  });

  describe('createDefaultDashboard', () => {
    let createdDashboard: any;

    beforeEach(async () => {
      dashboardRepo.findOne.mockResolvedValue(null);
      dashboardRepo.create.mockImplementation((d: any) => ({
        ...d,
        id: 'dash-new',
      }));
      dashboardRepo.save.mockImplementation(async (d: any) => ({
        ...d,
        id: d.id || 'dash-new',
      }));
      widgetRepo.create.mockImplementation((d: any) => ({ ...d }));
      widgetRepo.save.mockImplementation(async (widgets: any[]) =>
        widgets.map((w, i) => ({ ...w, id: `w-${i}` })),
      );

      const result = await service.getOrCreateDefaultDashboard(userId);
      createdDashboard = result.dashboard;
    });

    it('all widgets have metric in MetricKey enum', () => {
      const validKeys: MetricKey[] = [
        'test_case_count',
        'automation_status_distribution',
        'unmaintained_test_case_count',
        'coverage_gap_count',
        'test_cases_by_module',
        'upcoming_sprint_impact',
        'top_failed_search_queries',
      ];
      for (const widget of createdDashboard.widgets) {
        expect(validKeys).toContain(widget.config.metric);
      }
    });

    it('all widget widgetTypes are allowed for their metric', () => {
      for (const widget of createdDashboard.widgets) {
        expect(isWidgetTypeAllowed(widget.config.metric, widget.widgetType)).toBe(true);
      }
    });

    it('all layouts have i, x, y, w, h fields', () => {
      for (const widget of createdDashboard.widgets) {
        expect(widget.layout).toHaveProperty('i');
        expect(widget.layout).toHaveProperty('x');
        expect(widget.layout).toHaveProperty('y');
        expect(widget.layout).toHaveProperty('w');
        expect(widget.layout).toHaveProperty('h');
      }
    });
  });
});