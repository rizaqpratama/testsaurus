import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../platform/public/database-transaction-scopes';
import { AutomationActivityTime } from '../test-management/public/automation-health-evidence.registry';
@Injectable()
export class AutomationHealthAuditReader {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes) { }
  latestBecameAutoTimes(scope: DatabaseTransactionScope): Promise<AutomationActivityTime[]> {
    return this.scopes.within(scope, () => this.source.query(`SELECT al."entityId" AS "testCaseId", to_json(MAX(al."createdAt")) AS "lastAt"
   FROM audit_logs al WHERE al."entityType" = 'TestCase' AND (
    (al.action = 'created' AND al.diff->'after'->>'automationTestCoverage' = 'auto')
    OR (al.diff->'changes'->'automationTestCoverage'->>'new' = 'auto')) GROUP BY al."entityId"`));
  }
}
