import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestCaseUseCase } from './get-test-case.use-case';

@ApiTags('TestCases')
@Controller()
export class GetTestCaseController {
  constructor(private readonly operation: GetTestCaseUseCase) {}

  @Get('test-cases/:id')
  @ApiOperation({ operationId: 'TestCasesController_findOne', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES, 'TestCase')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }

  @Get('test-cases/:id/metadata')
  @ApiOperation({ operationId: 'TestCasesController_getMetadata', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES, 'TestCase')
  getMetadata(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id }).then((tc) => tc.metadata);
  }
}
