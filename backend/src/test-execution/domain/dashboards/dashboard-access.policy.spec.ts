import { Scope } from '../../../identity/public/scopes';
import { DashboardAccessPolicy } from './dashboard-access.policy';
describe('DashboardAccessPolicy', () => {
  const users = { getUserProjectRoles: vi.fn() };
  const policy = new DashboardAccessPolicy(users as any);
  beforeEach(() =>
    users.getUserProjectRoles.mockResolvedValue([
      { scopes: [Scope.READ_TEST_CASES] },
    ]),
  );
  it('checks current membership even when an API key allows the project', async () => {
    users.getUserProjectRoles.mockResolvedValue([]);
    await expect(
      policy.resolve(
        {
          user: { id: 1 } as any,
          apiKeyAuth: true,
          apiKey: { projectIds: [2], scopes: [] } as any,
        },
        2,
      ),
    ).rejects.toThrow('Not a member');
  });
  it('restricts super-admin API keys to their embedded allowlist and scopes', async () => {
    const req = {
      user: { id: 1, isSuperAdmin: true } as any,
      apiKeyAuth: true,
      apiKey: { projectIds: [2], scopes: [Scope.READ_TEST_CASES] } as any,
    };
    await expect(policy.resolve(req, 3)).rejects.toThrow('API key');
    const a = await policy.resolve(req, 2);
    expect(
      policy.permits(a, [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]),
    ).toBe(false);
    expect(policy.canEdit({ kind: 'project_default' } as any, a)).toBe(false);
  });
  it('requires all metric scopes and keeps private dashboards owner-only for super-admins', async () => {
    const a = await policy.resolve(
      { user: { id: 1, isSuperAdmin: true } as any },
      2,
    );
    expect(policy.canRead({ kind: 'personal', ownerUserId: 2 } as any, a)).toBe(
      false,
    );
    expect(policy.canEdit({ kind: 'personal', ownerUserId: 2 } as any, a)).toBe(
      false,
    );
    expect(
      policy.canEdit({ kind: 'project_default', ownerUserId: null } as any, a),
    ).toBe(true);
  });
  it('allows personal presentation edits without project write scope', async () => {
    const a = await policy.resolve({ user: { id: 1 } as any }, 2);
    expect(policy.canEdit({ kind: 'personal', ownerUserId: 1 } as any, a)).toBe(
      true,
    );
    expect(policy.canEdit({ kind: 'project_default' } as any, a)).toBe(false);
  });
});
