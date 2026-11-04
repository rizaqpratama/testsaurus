import { Injectable } from '@nestjs/common';
import { QUALIFYING_AUTOMATION_ITEM_STATUSES } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { AutomationHealthEvidence } from '../test-management/domain/automation-health-evidence';
import { COUNT_SCANNED_CANDIDATES_QUERY, STALE_TEST_CASES_QUERY } from './automation-health-check.sql';

type StaleRow = { id: number };

/** Keep each original joined SQL statement intact until the audit/evidence owner contracts are selected. */
@Injectable()
export class AutomationHealthEvidenceAdapter implements AutomationHealthEvidence {
  constructor(private readonly dataSource: DataSource) {}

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
}
