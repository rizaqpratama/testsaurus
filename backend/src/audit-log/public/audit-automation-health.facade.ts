import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { AuditAutomationHealthReader, AutomationActivityTime } from '../../test-management/public/automation-health-evidence.registry';
import { AutomationHealthAuditReader } from '../automation-health-audit.reader';
@Injectable()
export class AuditAutomationHealthFacade implements AuditAutomationHealthReader {
  constructor(private readonly activity: AutomationHealthAuditReader) { }
  latestBecameAutoTimes(scope: DatabaseTransactionScope): Promise<AutomationActivityTime[]> { return this.activity.latestBecameAutoTimes(scope); }
}
