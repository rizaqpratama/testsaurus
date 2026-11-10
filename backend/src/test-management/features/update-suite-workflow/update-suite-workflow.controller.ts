import { Body, Controller, Param, ParseIntPipe, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateSuiteWorkflowUseCase } from './update-suite-workflow.use-case';
import { UpsertTestSuiteWorkflowDto } from './upsert-test-suite-workflow.dto';

@ApiTags('TestSuites')
@Controller('projects/:projectId/test-suites')
export class UpdateSuiteWorkflowController {
  constructor(private readonly operation: UpdateSuiteWorkflowUseCase) {}

  @Patch(':id/workflows/:workflowId')
  @ApiOperation({ operationId: 'TestSuitesController_updateWorkflow', summary: undefined })
  @RequireScope(Scope.WRITE_FOLDERS)
  updateWorkflow(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Param('workflowId', ParseIntPipe) workflowId: number,
    @Body() dto: Partial<UpsertTestSuiteWorkflowDto>,
  ) {
    return this.operation.execute({ projectId, suiteId: id, workflowId, dto });
  }
}
