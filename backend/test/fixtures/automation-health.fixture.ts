import { parseAutomationHealthInactivityDays } from '../../src/test-management/domain/automation-health-policy';
import { RunAutomationHealthCheckUseCase } from '../../src/test-management/features/run-automation-health-check/run-automation-health-check.use-case';

export function automationHealthFixture(source: any, cases: any) {
  // Orchestration fixture: evidence policy is verified by the PostgreSQL oracle suite.
  const evidence = {
    async countScannedCandidates() { const [row] = await source.query('count-scanned'); return Number(row?.count ?? 0); },
    async findStaleTestCaseIds(days: number) { return (await source.query('find-stale', [days])).map((row: { id: number }) => row.id); },
  };
  const operation = new RunAutomationHealthCheckUseCase(evidence, cases);
  return {
    parseInactivityDays: parseAutomationHealthInactivityDays,
    countScannedCandidates: () => evidence.countScannedCandidates(),
    findStaleTestCaseIds: (days: number) => evidence.findStaleTestCaseIds(days),
    run: (inactivityDays: number) => operation.execute({ inactivityDays }),
  };
}
