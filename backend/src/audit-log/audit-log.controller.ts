import {
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { AuditLogService } from './audit-log.service';

@Controller()
export class AuditLogController {
  constructor(private readonly service: AuditLogService) {}

  /**
   * GET /api/v1/projects/:projectId/audit-logs
   * Query params: page, limit, entityType (TestCase|Folder|TestRun|TestRunItem), entityId
   */
  @Get('projects/:projectId/audit-logs')
  @RequireScope(Scope.READ_TEST_CASES)
  findByProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('entityType') entityType?: string,
    @Query('entityId', new DefaultValuePipe(0), ParseIntPipe) entityId?: number,
  ) {
    return this.service.findByProject(projectId, {
      page,
      limit,
      entityType,
      entityId: entityId || undefined,
    });
  }

  /**
   * GET /api/v1/projects/:projectId/audit-logs/actors?entityType=TestCase&entityId=6
   * Returns { createdBy, updatedBy } actor info for a specific entity.
   */
  @Get('projects/:projectId/audit-logs/actors')
  @RequireScope(Scope.READ_TEST_CASES)
  getEntityActors(
    @Query('entityType') entityType: string,
    @Query('entityId', ParseIntPipe) entityId: number,
  ) {
    return this.service.getEntityActors(entityType, entityId);
  }
}
