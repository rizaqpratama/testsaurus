import { AutomationHealthEvidenceRegistry } from './automation-health-evidence.registry';

it('fails closed before composition and rejects duplicate health evidence registration', () => {
  const registry = new AutomationHealthEvidenceRegistry();
  expect(() => registry.readers()).toThrow('not registered');
  const execution = { githubProjectIds: vi.fn(), latestExecutionTimes: vi.fn() };
  const audit = { latestBecameAutoTimes: vi.fn() };
  registry.register(execution, audit);
  expect(registry.readers()).toEqual({ execution, audit });
  expect(() => registry.register(execution, audit)).toThrow('already registered');
});
