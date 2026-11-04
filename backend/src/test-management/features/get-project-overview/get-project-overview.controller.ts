import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { GetProjectOverviewUseCase } from './get-project-overview.use-case';

@ApiTags('Projects')
@Controller('projects')
export class GetProjectOverviewController {
  constructor(private readonly operation: GetProjectOverviewUseCase) {}

  @Get(':id/stats')
  @ApiOperation({ operationId: 'ProjectsController_getStats', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  getStats(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ projectId: id });
  }
}
