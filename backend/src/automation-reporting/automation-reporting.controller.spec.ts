import { Test, TestingModule } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AutomationReportingController } from './automation-reporting.controller';
import { AutomationDashboardService } from './automation-dashboard.service';
import { AutomationReportingService } from './automation-reporting.service';
import { UsersService } from '../users/users.service';

describe('AutomationReportingController', () => {
  let controller: AutomationReportingController;
  let dashboardService: AutomationDashboardService;

  const mockReportingService = {
    selections: vi.fn(),
    replaceSelections: vi.fn(),
    quality: vi.fn(),
  };

  const mockDashboardService = {
    getDashboard: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AutomationReportingController],
      providers: [
        { provide: AutomationReportingService, useValue: mockReportingService },
        { provide: AutomationDashboardService, useValue: mockDashboardService },
        { provide: DataSource, useValue: { getRepository: vi.fn() } },
        { provide: UsersService, useValue: { getUserProjectRoles: vi.fn() } },
        Reflector,
      ],
    }).compile();

    controller = module.get(AutomationReportingController);
    dashboardService = module.get(AutomationDashboardService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('delegates automation-dashboard queries to the dashboard service', async () => {
    const payload = { rangeDays: 30, health: [] };
    mockDashboardService.getDashboard.mockResolvedValue(payload);

    const result = await controller.dashboard(12, { range: 30, branch: 'main', sortBy: 'health' });

    expect(result).toBe(payload);
    expect(dashboardService.getDashboard).toHaveBeenCalledWith(12, {
      range: 30,
      branch: 'main',
      sortBy: 'health',
    });
  });
});
