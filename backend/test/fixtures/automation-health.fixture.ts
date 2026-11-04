import { AutomationHealthEvidenceAdapter } from '../../src/automation-health-check/automation-health-evidence.adapter';
import { parseAutomationHealthInactivityDays } from '../../src/test-management/domain/automation-health-policy';
import { RunAutomationHealthCheckUseCase } from '../../src/test-management/features/run-automation-health-check/run-automation-health-check.use-case';

export function automationHealthFixture(source: any, cases: any) {
  const evidence = new AutomationHealthEvidenceAdapter(source);
  const operation = new RunAutomationHealthCheckUseCase(evidence, cases);
  return {
    parseInactivityDays: parseAutomationHealthInactivityDays,
    countScannedCandidates: () => evidence.countScannedCandidates(),
    findStaleTestCaseIds: (days: number) => evidence.findStaleTestCaseIds(days),
    run: (inactivityDays: number) => operation.execute({ inactivityDays }),
  };
}
