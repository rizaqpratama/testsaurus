import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';

import { ListTestSuitesUseCase } from './list-test-suites.use-case';

@ApiTags('TestSuites')
@Controller('projects/:projectId/test-suites')
export class ListTestSuitesController {
  constructor(private readonly operation: ListTestSuitesUseCase) {}

  @Get()
  @ApiOperation({ operationId: 'TestSuitesController_findAll', summary: undefined })
  @RequireScope(Scope.READ_FOLDERS)
  findAll(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
