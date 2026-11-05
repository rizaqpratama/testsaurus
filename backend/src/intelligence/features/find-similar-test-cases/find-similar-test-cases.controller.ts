import { Controller, DefaultValuePipe, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { FindSimilarTestCasesUseCase } from './find-similar-test-cases.use-case';

@ApiTags('TestCases')
@Controller()
export class FindSimilarTestCasesController {
  constructor(private readonly operation: FindSimilarTestCasesUseCase) {}

  @Get('test-cases/:id/similar')
  @ApiOperation({ operationId: 'TestCasesController_findSimilar', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES, 'TestCase')
  findSimilar(
    @Param('id', ParseIntPipe) id: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
  ) {
    return this.operation.execute({ id, limit });
  }
}
