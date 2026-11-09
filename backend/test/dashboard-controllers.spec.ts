import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { CreateDashboardController } from '../src/test-execution/features/create-dashboard/create-dashboard.controller';
import { DeleteDashboardController } from '../src/test-execution/features/delete-dashboard/delete-dashboard.controller';
import { GetDashboardController } from '../src/test-execution/features/get-dashboard/get-dashboard.controller';
import { GetDashboardWidgetDataController } from '../src/test-execution/features/get-dashboard-widget-data/get-dashboard-widget-data.controller';
import { ListDashboardWidgetCatalogController } from '../src/test-execution/features/list-dashboard-widget-catalog/list-dashboard-widget-catalog.controller';
import { ListDashboardsController } from '../src/test-execution/features/list-dashboards/list-dashboards.controller';
import { ListFailureTrendContributorsController } from '../src/test-execution/features/list-failure-trend-contributors/list-failure-trend-contributors.controller';
import { ListFailureTrendRankingController } from '../src/test-execution/features/list-failure-trend-ranking/list-failure-trend-ranking.controller';
import { ListTestCaseHealthScenariosController } from '../src/test-execution/features/list-test-case-health-scenarios/list-test-case-health-scenarios.controller';
import { ResetDashboardController } from '../src/test-execution/features/reset-dashboard/reset-dashboard.controller';
import { SaveDashboardController } from '../src/test-execution/features/save-dashboard/save-dashboard.controller';
import { SelectDashboardController } from '../src/test-execution/features/select-dashboard/select-dashboard.controller';

// @nestjs/swagger metadata keys (its constants module is not exported).
const API_OPERATION = 'swagger/apiOperation';
const API_USE_TAGS = 'swagger/apiUseTags';

const routes = [
  { controller: ListDashboardsController, handler: 'list', method: RequestMethod.GET, path: 'dashboards' },
  { controller: CreateDashboardController, handler: 'create', method: RequestMethod.POST, path: 'dashboards' },
  { controller: GetDashboardController, handler: 'get', method: RequestMethod.GET, path: 'dashboards/:dashboardId' },
  { controller: SaveDashboardController, handler: 'save', method: RequestMethod.PUT, path: 'dashboards/:dashboardId' },
  { controller: DeleteDashboardController, handler: 'remove', method: RequestMethod.DELETE, path: 'dashboards/:dashboardId' },
  { controller: ResetDashboardController, handler: 'reset', method: RequestMethod.POST, path: 'dashboards/:dashboardId/reset' },
  { controller: SelectDashboardController, handler: 'select', method: RequestMethod.PUT, path: 'dashboard-preference' },
  { controller: ListDashboardWidgetCatalogController, handler: 'catalog', method: RequestMethod.GET, path: 'dashboard/widget-catalog' },
  { controller: GetDashboardWidgetDataController, handler: 'batch', method: RequestMethod.POST, path: 'dashboard/widgets/data' },
  { controller: ListTestCaseHealthScenariosController, handler: 'healthScenarios', method: RequestMethod.GET, path: 'dashboard/test-case-health/scenarios' },
  { controller: ListFailureTrendRankingController, handler: 'failureRanking', method: RequestMethod.GET, path: 'dashboard/failure-trends/ranking' },
  { controller: ListFailureTrendContributorsController, handler: 'failureContributors', method: RequestMethod.GET, path: 'dashboard/failure-trends/contributors' },
] as const;

describe('dashboard controllers', () => {
  it.each(routes)('$handler keeps its method, URL and published API identity', ({ controller, handler, method, path }) => {
    const handle = (controller.prototype as any)[handler];
    expect(Reflect.getMetadata(PATH_METADATA, controller)).toBe('projects/:projectId');
    expect(Reflect.getMetadata(METHOD_METADATA, handle)).toBe(method);
    expect(Reflect.getMetadata(PATH_METADATA, handle)).toBe(path);
    // The OpenAPI document must not change: the tag and operationId keep their pre-split values.
    expect(Reflect.getMetadata(API_USE_TAGS, controller)).toEqual(['Project dashboards']);
    expect(Reflect.getMetadata(API_OPERATION, handle).operationId).toBe(`DashboardsController_${handler}`);
    // Dashboards authorize through the access policy, not route-level scope metadata.
    expect(Reflect.getMetadata('requiredScope', handle)).toBeUndefined();
    expect(Reflect.getMetadata('__guards__', controller)).toBeUndefined();
  });

  it('keeps the published summaries on the three documented operations', () => {
    const summary = (controller: any, handler: string) => Reflect.getMetadata(API_OPERATION, controller.prototype[handler]).summary;
    expect(summary(ListDashboardsController, 'list')).toBe('List the shared default and caller-owned dashboards, with remembered selection');
    expect(summary(CreateDashboardController, 'create')).toBe('Create a private dashboard; optionally copy an accessible dashboard');
    expect(summary(SaveDashboardController, 'save')).toBe('Atomically save name and widgets; stale revisions return 409');
    expect(summary(GetDashboardController, 'get')).toBeUndefined();
  });

  it('resolves access from the request before the operation runs, and forwards the caller context', async () => {
    const calls: string[] = [];
    const access = { userId: 1, scopes: new Set<string>(), allScopes: false };
    const policy = { resolve: vi.fn(async () => { calls.push('resolve'); return access; }) };
    const operation = { execute: vi.fn(async () => { calls.push('execute'); return 'result'; }) };
    const req = { user: { id: 1 } } as any;
    await new CreateDashboardController(operation as any, policy as any).create(4, req, { name: 'Mine', sourceDashboardId: 9 });
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 4, access, name: 'Mine', sourceDashboardId: 9 });
    await new SaveDashboardController(operation as any, policy as any).save(4, 7, req, { name: 'N', widgets: [], expectedRevision: 2 });
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 4, id: 7, access, changes: { name: 'N', widgets: [], expectedRevision: 2 } });
    await new ResetDashboardController(operation as any, policy as any).reset(4, 7, req, { expectedRevision: 2 });
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 4, id: 7, access, expectedRevision: 2 });
    await new DeleteDashboardController(operation as any, policy as any).remove(4, 7, req, 2);
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 4, id: 7, access, expectedRevision: 2 });
    await new SelectDashboardController(operation as any, policy as any).select(4, req, { dashboardId: 7 });
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 4, id: 7, access });
    await new GetDashboardWidgetDataController(operation as any, policy as any).batch(4, req, { widgets: [] });
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 4, access, widgets: [] });
    expect(calls.filter((call) => call === 'resolve')).toHaveLength(6);
    expect(calls[0]).toBe('resolve');
    expect(calls[1]).toBe('execute');
  });

  it('does not run the operation when access resolution fails', async () => {
    const policy = { resolve: vi.fn().mockRejectedValue(new Error('Not a member of this project')) };
    const operation = { execute: vi.fn() };
    await expect(new ListDashboardsController(operation as any, policy as any).list(4, {} as any)).rejects.toThrow('Not a member');
    await expect(new ListFailureTrendRankingController(operation as any, policy as any).failureRanking(4, {} as any, 'a', 'b')).rejects.toThrow('Not a member');
    expect(operation.execute).not.toHaveBeenCalled();
  });

  it('defaults the paging and window query values the way the published API documents them', async () => {
    const access = { userId: 1, scopes: new Set<string>(), allScopes: true };
    const policy = { resolve: vi.fn().mockResolvedValue(access) };
    const operation = { execute: vi.fn() };
    await new ListTestCaseHealthScenariosController(operation as any, policy as any).healthScenarios(4, {} as any, 'flaky');
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 4, access, state: 'flaky', search: '', page: '1', limit: '20', historyWindowSize: '10', recencyDays: '30', evaluatedAt: undefined });
    await new ListFailureTrendRankingController(operation as any, policy as any).failureRanking(4, {} as any, 'a', 'b');
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 4, access, from: 'a', to: 'b', sortBy: 'failure_count', page: '1', limit: '20' });
    await new ListFailureTrendContributorsController(operation as any, policy as any).failureContributors(4, {} as any, 'a', 'b');
    expect(operation.execute).toHaveBeenLastCalledWith({ projectId: 4, access, from: 'a', to: 'b', day: undefined, scenarioKey: undefined, page: '1', limit: '20' });
  });
});
