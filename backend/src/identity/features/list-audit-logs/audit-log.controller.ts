import {
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { RequireScope } from '../../public/require-scope.decorator';
import { Scope } from '../../public/scopes';
import { ListAuditLogsUseCase } from './list-audit-logs.use-case';

@Controller()
export class ListAuditLogsController {
  constructor(private readonly listAuditLogs: ListAuditLogsUseCase) {}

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
    return this.listAuditLogs.execute({ projectId, options: {
      page,
      limit,
      entityType,
      entityId: entityId || undefined,
    } });
  }
}
