import { Inject, Injectable, Logger } from '@nestjs/common';
import { AUTOMATION_HEALTH_CHECK_ACTOR_SUB, AutomationHealthCheckResult } from '@testsaurus/shared';
import { AutomationHealthCheckPartialFailureError } from '../../../automation-health-check/automation-health-check.errors';
import { AUTOMATION_HEALTH_EVIDENCE, AutomationHealthEvidence } from '../../domain/automation-health-evidence';
import { CatalogCasesFacade } from '../../public/catalog-cases.facade';

@Injectable()
export class RunAutomationHealthCheckUseCase {
  private readonly logger = new Logger('AutomationHealthCheckService');
  constructor(@Inject(AUTOMATION_HEALTH_EVIDENCE) private readonly evidence: AutomationHealthEvidence, private readonly testCasesService: CatalogCasesFacade) {}

  async execute(input: { inactivityDays: number }): Promise<AutomationHealthCheckResult> {
    const { inactivityDays } = input;
    const scanned = await this.evidence.countScannedCandidates();
    const staleIds = await this.evidence.findStaleTestCaseIds(inactivityDays);
    let flipped = 0;
    let unchanged = 0;
    let errors = 0;

    for (const testCaseId of staleIds) {
      try {
        const current = await this.testCasesService.findOne(testCaseId);
        if (current.automationTestCoverage !== 'auto') {
          unchanged += 1;
          continue;
        }
        await this.testCasesService.update(
          testCaseId,
          { automationTestCoverage: 'stale' },
          { id: null, sub: AUTOMATION_HEALTH_CHECK_ACTOR_SUB },
          {
            action: 'scheduled_health_check',
            reason: `No qualifying GitHub execution within the last ${inactivityDays} day(s).`,
            inactivityDays,
          },
        );
        flipped += 1;
      } catch (error: unknown) {
        errors += 1;
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Failed to mark test case #${testCaseId} as stale: ${message}`);
      }
    }

    const healthy = Math.max(0, scanned - staleIds.length);
    const result: AutomationHealthCheckResult = {
      scanned,
      stale: staleIds.length,
      flipped,
      healthy,
      unchanged,
      errors,
    };

    if (errors > 0) {
      throw new AutomationHealthCheckPartialFailureError(result);
    }

    return result;
  }
}
