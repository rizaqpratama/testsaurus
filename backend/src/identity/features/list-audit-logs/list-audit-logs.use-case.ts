import { Injectable } from '@nestjs/common';
import { AuditLogService } from '../../domain/audit-log.service';

@Injectable()
export class ListAuditLogsUseCase {
  constructor(private readonly audit: AuditLogService) {}

  execute(input: { projectId: number; options: { page: number; limit: number; entityType?: string; entityId?: number } }): ReturnType<AuditLogService['findByProject']> {
    return this.audit.findByProject(input.projectId, input.options);
  }
}
