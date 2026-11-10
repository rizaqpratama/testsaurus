import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { GetTestSuiteUseCase } from './get-test-suite.use-case';

@ApiTags('TestSuites')
@Controller('projects/:projectId/test-suites')
export class GetTestSuiteController {
  constructor(private readonly operation: GetTestSuiteUseCase) {}

  @Get(':id')
  @ApiOperation({ operationId: 'TestSuitesController_findOne', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  findOne(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.operation.execute({ projectId, id });
  }
}
