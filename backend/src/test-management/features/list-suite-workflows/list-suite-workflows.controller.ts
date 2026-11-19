import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { ListSuiteWorkflowsUseCase } from './list-suite-workflows.use-case';

@ApiTags('TestSuites')
@Controller('projects/:projectId/test-suites')
export class ListSuiteWorkflowsController {
  constructor(private readonly operation: ListSuiteWorkflowsUseCase) {}

  @Get(':id/workflows')
  @ApiOperation({ operationId: 'TestSuitesController_listWorkflows', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  listWorkflows(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.operation.execute({ projectId, suiteId: id });
  }
}
