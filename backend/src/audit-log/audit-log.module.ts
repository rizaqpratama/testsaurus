import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogController } from './audit-log.controller';
import { AuditLog } from './audit-log.entity';
import { AuditLogService } from './audit-log.service';
import { AutomationHealthAuditReader } from './automation-health-audit.reader';
import { AuditAutomationHealthFacade } from './public/audit-automation-health.facade';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
  providers: [AuditAutomationHealthFacade, AutomationHealthAuditReader,AuditLogService],
  controllers: [AuditLogController],
  exports: [AuditAutomationHealthFacade,AuditLogService],
})
export class AuditLogModule {}
