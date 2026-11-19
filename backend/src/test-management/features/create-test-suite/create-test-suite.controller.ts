import { Body, Controller, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateTestSuiteDto } from './create-test-suite.dto';
import { CreateTestSuiteUseCase } from './create-test-suite.use-case';

@ApiTags('TestSuites')
@Controller('projects/:projectId/test-suites')
export class CreateTestSuiteController {
  constructor(private readonly operation: CreateTestSuiteUseCase) {}

  @Post()
  @ApiOperation({ operationId: 'TestSuitesController_create', summary: undefined })
  @RequireScope(Scope.WRITE_FOLDERS)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestSuiteDto,
  ) {
    return this.operation.execute({ projectId, dto });
  }
}
