import { Body, Controller, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateSuiteWorkflowUseCase } from './create-suite-workflow.use-case';
import { UpsertTestSuiteWorkflowDto } from './upsert-test-suite-workflow.dto';

@ApiTags('TestSuites')
@Controller('projects/:projectId/test-suites')
export class CreateSuiteWorkflowController {
  constructor(private readonly operation: CreateSuiteWorkflowUseCase) {}

  @Post(':id/workflows')
  @ApiOperation({ operationId: 'TestSuitesController_createWorkflow', summary: undefined })
  @RequireScope(Scope.WRITE_FOLDERS)
  createWorkflow(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpsertTestSuiteWorkflowDto,
  ) {
    return this.operation.execute({ projectId, suiteId: id, dto });
  }
}
