import { Reflector } from '@nestjs/core';
import { validate } from 'class-validator';
import 'reflect-metadata';
import { ProjectScopeGuard } from '../identity/public/project-scope.guard';
import { REQUIRED_SCOPE_KEY } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { SuperAdminGuard } from '../identity/public/super-admin.guard';
import { AutomationReportingController } from './automation-reporting.controller';
import { UpdateDashboardAutomationTestRunsDto } from './dto/update-dashboard-automation-test-runs.dto';

describe('Measurement API contract', () => {
  it('requires read scope to view and write scope to change membership', () => {
    const handlers = AutomationReportingController.prototype;
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, handlers.selections).scopes).toEqual([Scope.READ_TEST_RUNS]);
    for (const handler of [handlers.replace, handlers.updateSelections]) {
      expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, handler).scopes).toEqual([Scope.WRITE_TEST_RUNS]);
    }
  });
  it('passes only the explicit changes and authenticated actor to the service', async () => {
    const service = { updateSelections: vi.fn().mockResolvedValue([{ id: 1 }]) };
    const controller = new AutomationReportingController(service as any, {} as any, {} as any);
    await controller.updateSelections(7, { addTestRunIds: [1], removeTestRunIds: [2] }, { user: { id: 8, auth0Sub: 'auth0|8' } });
    expect(service.updateSelections).toHaveBeenCalledWith(7, [1], [2], { id: 8, sub: 'auth0|8' });
  });
  it.each([
    {}, { addTestRunIds: '1', removeTestRunIds: [] }, { addTestRunIds: [1, 1], removeTestRunIds: [] },
    { addTestRunIds: [0], removeTestRunIds: [] }, { addTestRunIds: [1.5], removeTestRunIds: [] },
    { addTestRunIds: [], removeTestRunIds: Array.from({ length: 51 }, (_, i) => i + 1) },
  ])('rejects invalid mutation payload %j', async (body) => {
    expect((await validate(Object.assign(new UpdateDashboardAutomationTestRunsDto(), body))).length).toBeGreaterThan(0);
  });
});

describe('Measurement authorization', () => {
  const request = (user: unknown) => ({ params: { projectId: '7' }, user });
  const context = (req: unknown, handler = AutomationReportingController.prototype.updateSelections) => ({
    getHandler: () => handler, switchToHttp: () => ({ getRequest: () => req }),
  }) as any;

  it('rejects anonymous users and readers attempting to change measurement', async () => {
    const users = { getUserProjectRoles: vi.fn().mockResolvedValue([{ scopes: [Scope.READ_TEST_RUNS] }]) };
    const guard = new ProjectScopeGuard(new Reflector(), {} as any, users as any);
    await expect(guard.canActivate(context(request(null)))).rejects.toThrow('Unauthorized');
    await expect(guard.canActivate(context(request({ id: 8 })))).rejects.toThrow('Requires any of scopes');
    await expect(guard.canActivate(context(request({ id: 8 }), AutomationReportingController.prototype.selections))).resolves.toBe(true);
  });

  it('checks the caller membership in the requested project before allowing writes', async () => {
    const users = { getUserProjectRoles: vi.fn().mockResolvedValue([]) };
    const guard = new ProjectScopeGuard(new Reflector(), {} as any, users as any);
    await expect(guard.canActivate(context(request({ id: 8 })))).rejects.toThrow('Not a member');
    expect(users.getUserProjectRoles).toHaveBeenCalledWith(8, 7);
    users.getUserProjectRoles.mockResolvedValue([{ scopes: [Scope.WRITE_TEST_RUNS] }]);
    await expect(guard.canActivate(context(request({ id: 8 })))).resolves.toBe(true);
  });
});

describe('Build exclusion authorization', () => {
  it('requires the real SuperAdminGuard on exclusion mutations and refuses project writers', () => {
    const handler = AutomationReportingController.prototype.updateBuildExclusion;
    expect(Reflect.getMetadata('__guards__', handler)).toContain(SuperAdminGuard);
    const guard = new SuperAdminGuard();
    const context = (user: unknown) => ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as any;
    expect(() => guard.canActivate(context({ id: 1, isSuperAdmin: false }))).toThrow('Super admin access required');
    expect(() => guard.canActivate(context(null))).toThrow();
    expect(guard.canActivate(context({ id: 1, isSuperAdmin: true }))).toBe(true);
  });
});
