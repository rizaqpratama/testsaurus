import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListProjectStepsUseCase } from './list-project-steps.use-case';

@ApiTags('TestCases')
@Controller()
export class ListProjectStepsController {
  constructor(private readonly operation: ListProjectStepsUseCase) {}

  @Get('projects/:projectId/steps')
  @ApiOperation({ operationId: 'TestCasesController_getSteps', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  getSteps(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
