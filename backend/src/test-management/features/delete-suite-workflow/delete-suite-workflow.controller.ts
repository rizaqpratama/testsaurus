import { Controller, Delete, HttpCode, HttpStatus, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { DeleteSuiteWorkflowUseCase } from './delete-suite-workflow.use-case';

@ApiTags('TestSuites')
@Controller('projects/:projectId/test-suites')
export class DeleteSuiteWorkflowController {
  constructor(private readonly operation: DeleteSuiteWorkflowUseCase) {}

  @Delete(':id/workflows/:workflowId')
  @ApiOperation({ operationId: 'TestSuitesController_removeWorkflow', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_FOLDERS)
  removeWorkflow(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Param('workflowId', ParseIntPipe) workflowId: number,
  ) {
    return this.operation.execute({ projectId, suiteId: id, workflowId });
  }
}
