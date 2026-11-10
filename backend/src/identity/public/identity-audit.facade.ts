import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { AuditLogService } from '../domain/audit-log.service';
import { AuditAction, AuditActor, AuditEntityType, AuditExportRow, AuditWrite } from './audit-record';

/** Business audit ledger. Event selection remains with the calling context. */
@Injectable()
export class IdentityAuditFacade {
  constructor(private readonly ledger: AuditLogService) {}

  log(entityType: AuditEntityType, entityId: number, projectId: number, action: AuditAction,
    actor: AuditActor, diff: Record<string, any>): Promise<void> {
    return this.ledger.log(entityType, entityId, projectId, action, actor, diff);
  }

  writeTransactional(scope: DatabaseTransactionScope, entry: AuditWrite): Promise<void> {
    return this.ledger.writeTransactional(scope, entry);
  }

  insertRestored(scope: DatabaseTransactionScope, entry: AuditWrite): Promise<void> {
    return this.ledger.insertRestored(scope, entry);
  }

  clearProject(scope: DatabaseTransactionScope, projectId: number): Promise<void> {
    return this.ledger.clearProject(scope, projectId);
  }

  exportProject(scope: DatabaseTransactionScope, projectId: number): Promise<AuditExportRow[]> {
    return this.ledger.exportProject(scope, projectId);
  }
}
