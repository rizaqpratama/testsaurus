import { Injectable } from '@nestjs/common';
import { AuditLogService } from '../../domain/audit-log.service';

@Injectable()
export class GetAuditLogActorsUseCase {
  constructor(private readonly audit: AuditLogService) {}

  execute(input: { entityType: string; entityId: number }): ReturnType<AuditLogService['getEntityActors']> {
    return this.audit.getEntityActors(input.entityType, input.entityId);
  }
}
