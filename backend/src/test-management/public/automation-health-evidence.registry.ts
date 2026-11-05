import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
export interface AutomationActivityTime { testCaseId: number; lastAt: string; }
export interface ExecutionAutomationHealthReader {
  githubProjectIds(scope: DatabaseTransactionScope): Promise<number[]>;
  latestExecutionTimes(scope: DatabaseTransactionScope): Promise<AutomationActivityTime[]>;
}
export interface AuditAutomationHealthReader {
  latestBecameAutoTimes(scope: DatabaseTransactionScope): Promise<AutomationActivityTime[]>;
}
/** Owner readers register during application construction, before scheduled work can run. */
@Injectable()
export class AutomationHealthEvidenceRegistry {
  private execution?: ExecutionAutomationHealthReader;
  private audit?: AuditAutomationHealthReader;
  register(execution: ExecutionAutomationHealthReader, audit: AuditAutomationHealthReader): void {
    if (this.execution || this.audit) throw new Error('Automation health evidence is already registered');
    this.execution = execution; this.audit = audit;
  }
  readers(): { execution: ExecutionAutomationHealthReader; audit: AuditAutomationHealthReader } {
    if (!this.execution || !this.audit) throw new Error('Automation health evidence is not registered');
    return { execution: this.execution, audit: this.audit };
  }
}
