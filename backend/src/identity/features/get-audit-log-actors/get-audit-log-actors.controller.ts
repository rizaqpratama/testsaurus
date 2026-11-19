import { Controller, Get, ParseIntPipe, Query } from '@nestjs/common';
import { RequireScope } from '../../public/require-scope.decorator';
import { Scope } from '../../public/scopes';
import { GetAuditLogActorsUseCase } from './get-audit-log-actors.use-case';

@Controller()
export class GetAuditLogActorsController {
  constructor(private readonly getAuditActors: GetAuditLogActorsUseCase) {}

  @Get('projects/:projectId/audit-logs/actors')
  @RequireScope(Scope.READ_TEST_CASES)
  getEntityActors(
    @Query('entityType') entityType: string,
    @Query('entityId', ParseIntPipe) entityId: number,
  ): ReturnType<GetAuditLogActorsUseCase['execute']> {
    return this.getAuditActors.execute({ entityType, entityId });
  }
}
