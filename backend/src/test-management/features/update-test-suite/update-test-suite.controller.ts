import { Body, Controller, Param, ParseIntPipe, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateTestSuiteDto } from './update-test-suite.dto';
import { UpdateTestSuiteUseCase } from './update-test-suite.use-case';

@ApiTags('TestSuites')
@Controller('projects/:projectId/test-suites')
export class UpdateTestSuiteController {
  constructor(private readonly operation: UpdateTestSuiteUseCase) {}

  @Patch(':id')
  @ApiOperation({ operationId: 'TestSuitesController_update', summary: undefined })
  @RequireScope(Scope.WRITE_FOLDERS)
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestSuiteDto,
  ) {
    return this.operation.execute({ projectId, id, dto });
  }
}
