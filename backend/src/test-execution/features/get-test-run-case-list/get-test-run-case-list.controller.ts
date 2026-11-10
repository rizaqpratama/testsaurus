import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestRunCaseListUseCase } from './get-test-run-case-list.use-case';

@ApiTags('TestRuns')
@Controller()
export class GetTestRunCaseListController {
  constructor(private readonly operation: GetTestRunCaseListUseCase) {}

  @Get('test-runs/:id/test-case-list')
  @ApiOperation({ operationId: 'TestRunsController_findTestCaseList', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  findTestCaseList(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
