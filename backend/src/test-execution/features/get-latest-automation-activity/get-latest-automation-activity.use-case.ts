import { Inject, Injectable } from '@nestjs/common';
import { QUALIFYING_AUTOMATION_ITEM_STATUSES } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScope, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { AutomationActivityTime } from '../../../test-management/public/automation-health-evidence.registry';
@Injectable()
export class GetLatestAutomationActivityUseCase {
  constructor(private readonly source: DataSource, @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes) { }
  execute(input: { scope: DatabaseTransactionScope }): Promise<AutomationActivityTime[]> {
    return this.scopes.within(input.scope, () => this.source.query(`SELECT i."testCaseId", to_json(MAX(e."finishedAt")) AS "lastAt"
   FROM test_run_items i INNER JOIN test_run_executions e ON e.id = i."testRunExecutionId"
   INNER JOIN test_runs r ON r.id = i."testRunId" WHERE r."executionMode" = 'automated' AND e.trigger = 'github'
    AND e."finishedAt" IS NOT NULL AND i."executionStatus" = ANY($1::text[]) GROUP BY i."testCaseId"`, [[...QUALIFYING_AUTOMATION_ITEM_STATUSES]]));
  }
}
