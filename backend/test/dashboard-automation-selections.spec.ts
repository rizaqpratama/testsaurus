import { Reflector } from '@nestjs/core';
import { validate } from 'class-validator';
import 'reflect-metadata';
import { ProjectScopeGuard } from '../src/identity/public/project-scope.guard';
import { REQUIRED_SCOPE_KEY } from '../src/identity/public/require-scope.decorator';
import { Scope } from '../src/identity/public/scopes';
import { SuperAdminGuard } from '../src/identity/public/super-admin.guard';
import { ListDashboardAutomationTestRunsController } from '../src/test-execution/features/list-dashboard-automation-test-runs/list-dashboard-automation-test-runs.controller';
import { ReplaceDashboardAutomationTestRunsController } from '../src/test-execution/features/replace-dashboard-automation-test-runs/replace-dashboard-automation-test-runs.controller';
import { UpdateBuildExclusionController } from '../src/test-execution/features/update-build-exclusion/update-build-exclusion.controller';
import { UpdateDashboardAutomationTestRunsController } from '../src/test-execution/features/update-dashboard-automation-test-runs/update-dashboard-automation-test-runs.controller';
import { UpdateDashboardAutomationTestRunsDto } from '../src/test-execution/features/update-dashboard-automation-test-runs/update-dashboard-automation-test-runs.dto';

describe('Measurement API contract', () => {
  it('requires read scope to view and write scope to change membership', () => {
    expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, ListDashboardAutomationTestRunsController.prototype.selections).scopes).toEqual([Scope.READ_TEST_RUNS]);
    for (const handler of [ReplaceDashboardAutomationTestRunsController.prototype.replace, UpdateDashboardAutomationTestRunsController.prototype.updateSelections]) {
      expect(Reflect.getMetadata(REQUIRED_SCOPE_KEY, handler).scopes).toEqual([Scope.WRITE_TEST_RUNS]);
    }
  });
  it('passes only the explicit changes and authenticated actor to the operation', async () => {
    const operation = { execute: vi.fn().mockResolvedValue([{ id: 1 }]) };
    const controller = new UpdateDashboardAutomationTestRunsController(operation as any);
    await controller.updateSelections(7, { addTestRunIds: [1], removeTestRunIds: [2] }, { user: { id: 8, auth0Sub: 'auth0|8' } });
    expect(operation.execute).toHaveBeenCalledWith({ projectId: 7, addTestRunIds: [1], removeTestRunIds: [2], actor: { id: 8, sub: 'auth0|8' } });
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
  const context = (req: unknown, handler = UpdateDashboardAutomationTestRunsController.prototype.updateSelections) => ({
    getHandler: () => handler, switchToHttp: () => ({ getRequest: () => req }),
  }) as any;

  it('rejects anonymous users and readers attempting to change measurement', async () => {
    const users = { getUserProjectRoles: vi.fn().mockResolvedValue([{ scopes: [Scope.READ_TEST_RUNS] }]) };
    const guard = new ProjectScopeGuard(new Reflector(), {} as any, users as any);
    await expect(guard.canActivate(context(request(null)))).rejects.toThrow('Unauthorized');
    await expect(guard.canActivate(context(request({ id: 8 })))).rejects.toThrow('Requires any of scopes');
    await expect(guard.canActivate(context(request({ id: 8 }), ListDashboardAutomationTestRunsController.prototype.selections))).resolves.toBe(true);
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
    const handler = UpdateBuildExclusionController.prototype.updateBuildExclusion;
    expect(Reflect.getMetadata('__guards__', handler)).toContain(SuperAdminGuard);
    const guard = new SuperAdminGuard();
    const context = (user: unknown) => ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as any;
    expect(() => guard.canActivate(context({ id: 1, isSuperAdmin: false }))).toThrow('Super admin access required');
    expect(() => guard.canActivate(context(null))).toThrow();
    expect(guard.canActivate(context({ id: 1, isSuperAdmin: true }))).toBe(true);
  });
});
