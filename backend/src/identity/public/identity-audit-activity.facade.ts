import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { AutomationHealthAuditReader } from '../adapters/automation-health-audit.reader';
@Injectable()
export class IdentityAuditActivityFacade {
  constructor(private readonly activity: AutomationHealthAuditReader) { }
  latestBecameAutoTimes(scope: DatabaseTransactionScope): Promise<Array<{ testCaseId: number; lastAt: string }>> {
    return this.activity.latestBecameAutoTimes(scope);
  }
}
