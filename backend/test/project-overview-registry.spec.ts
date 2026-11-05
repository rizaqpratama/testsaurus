import { ProjectExecutionOverviewRegistry } from '../src/test-management/public/project-execution-overview.registry';

it('fails closed if execution overview composition is missing', () => {
  expect(() => new ProjectExecutionOverviewRegistry().read(10)).toThrow('not registered');
});

it('rejects a duplicate evidence supplier instead of silently changing ownership', async () => {
  const registry = new ProjectExecutionOverviewRegistry();
  const first = vi.fn().mockResolvedValue({ testRuns: { total: 3 }, teamWorkload: [] });
  registry.register(first);
  expect(() => registry.register(vi.fn())).toThrow('already registered');
  await expect(registry.read(10)).resolves.toMatchObject({ testRuns: { total: 3 } });
  expect(first).toHaveBeenCalledWith(10);
});
