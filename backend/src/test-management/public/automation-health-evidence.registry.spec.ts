import { AutomationHealthEvidenceRegistry } from './automation-health-evidence.registry';

it('fails closed until both owners register and rejects duplicate registration', () => {
  const registry = new AutomationHealthEvidenceRegistry();
  expect(() => registry.readers()).toThrow('not registered');
  const execution = { githubProjectIds: vi.fn(), latestExecutionTimes: vi.fn() };
  const audit = { latestBecameAutoTimes: vi.fn() };
  registry.registerExecution(execution);
  expect(() => registry.readers()).toThrow('not registered');
  registry.registerAudit(audit);
  expect(registry.readers()).toEqual({ execution, audit });
  expect(() => registry.registerExecution(execution)).toThrow('already registered');
  expect(() => registry.registerAudit(audit)).toThrow('already registered');
});
