import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../platform/public/database-transaction-scopes';
import { AutomationHealthEvidence } from '../domain/automation-health-evidence';
import { AutomationHealthEvidenceRegistry } from '../public/automation-health-evidence.registry';
@Injectable()
export class AutomationHealthEvidenceAdapter implements AutomationHealthEvidence {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
    private readonly evidence: AutomationHealthEvidenceRegistry) { }
  private snapshot<T>(operation: (scope: DatabaseTransactionScope) => Promise<T>): Promise<T> {
    const active = this.scopes.current();
    if (active) return this.scopes.within(active, () => operation(active));
    return this.source.transaction('REPEATABLE READ', async () => {
      const scope = this.scopes.current();
      if (!scope) throw new Error('Automation health snapshot requires an active scope');
      return this.scopes.within(scope, () => operation(scope));
    });
  }
  countScannedCandidates(): Promise<number> {
    return this.snapshot(async scope => {
      const projects = await this.evidence.readers().execution.githubProjectIds(scope);
      const [row] = await this.source.query(`SELECT COUNT(*)::text AS count FROM test_cases tc
    WHERE tc."projectId" = ANY($1::int[]) AND tc."automationTestCoverage" = 'auto' AND tc.status = 'active' AND tc."isEmbedded" = false AND tc."deletedAt" IS NULL`, [projects]);
      return Number(row?.count ?? 0);
    });
  }
  findStaleTestCaseIds(inactivityDays: number): Promise<number[]> {
    return this.snapshot(async scope => {
      const { execution, audit } = this.evidence.readers();
      const projects = await execution.githubProjectIds(scope);
      const executions = await execution.latestExecutionTimes(scope);
      const transitions = await audit.latestBecameAutoTimes(scope);
      const rows = await this.source.query(`SELECT tc.id FROM test_cases tc
    LEFT JOIN jsonb_to_recordset($3::jsonb) le("testCaseId" integer, "lastAt" timestamptz) ON le."testCaseId" = tc.id
    LEFT JOIN jsonb_to_recordset($4::jsonb) lba("testCaseId" integer, "lastAt" timestamptz) ON lba."testCaseId" = tc.id
    WHERE tc."projectId" = ANY($2::int[]) AND tc."automationTestCoverage" = 'auto' AND tc.status = 'active' AND tc."isEmbedded" = false AND tc."deletedAt" IS NULL
    AND GREATEST(COALESCE(le."lastAt", '-infinity'::timestamptz), COALESCE(lba."lastAt", '-infinity'::timestamptz), tc."createdAt")
     < NOW() - ($1::int * INTERVAL '1 day') ORDER BY tc.id`, [inactivityDays, projects, JSON.stringify(executions), JSON.stringify(transitions)]);
      return rows.map((row: { id: number }) => row.id);
    });
  }
}
