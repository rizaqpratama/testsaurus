import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import {
  type AutomationHealthCheckResult,
  AUTOMATION_HEALTH_CHECK_ACTOR_SUB,
  parseInactivityDaysFromPayload,
  QUALIFYING_AUTOMATION_ITEM_STATUSES,
} from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { CatalogCasesFacade } from '../test-management/public/catalog-cases.facade';
import { AutomationHealthCheckPartialFailureError } from './automation-health-check.errors';
import { COUNT_SCANNED_CANDIDATES_QUERY, STALE_TEST_CASES_QUERY } from './automation-health-check.sql';

type StaleRow = { id: number };

@Injectable()
export class AutomationHealthCheckService {
  private readonly logger = new Logger(AutomationHealthCheckService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly testCasesService: CatalogCasesFacade,
  ) {}

  parseInactivityDays(payload: unknown): number {
    try {
      return parseInactivityDaysFromPayload(payload);
    } catch {
      throw new BadRequestException('inactivityDays must be an integer >= 1');
    }
  }

  async countScannedCandidates(): Promise<number> {
    const [row] = await this.dataSource.query<Array<{ count: string }>>(
      COUNT_SCANNED_CANDIDATES_QUERY,
    );
    return Number(row?.count ?? 0);
  }

  async findStaleTestCaseIds(inactivityDays: number): Promise<number[]> {
    const rows = await this.dataSource.query<StaleRow[]>(
      STALE_TEST_CASES_QUERY,
      [inactivityDays, [...QUALIFYING_AUTOMATION_ITEM_STATUSES]],
    );
    return rows.map((row) => row.id);
  }

  async run(inactivityDays: number): Promise<AutomationHealthCheckResult> {
    const scanned = await this.countScannedCandidates();
    const staleIds = await this.findStaleTestCaseIds(inactivityDays);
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
