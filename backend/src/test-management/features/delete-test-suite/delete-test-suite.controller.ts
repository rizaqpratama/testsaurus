import { Controller, Delete, HttpCode, HttpStatus, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { DeleteTestSuiteUseCase } from './delete-test-suite.use-case';

@ApiTags('TestSuites')
@Controller('projects/:projectId/test-suites')
export class DeleteTestSuiteController {
  constructor(private readonly operation: DeleteTestSuiteUseCase) {}

  @Delete(':id')
  @ApiOperation({ operationId: 'TestSuitesController_remove', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_FOLDERS)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.operation.execute({ projectId, id });
  }
}
