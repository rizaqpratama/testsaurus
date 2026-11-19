import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { FindTestCaseTitleConflictsUseCase } from './find-test-case-title-conflicts.use-case';
import { TitleConflictQueryDto } from './title-conflict-query.dto';

@ApiTags('TestCases')
@Controller()
export class FindTestCaseTitleConflictsController {
  constructor(private readonly operation: FindTestCaseTitleConflictsUseCase) {}

  @Get('projects/:projectId/test-cases/title-conflicts')
  @ApiOperation({ operationId: 'TestCasesController_findTitleConflicts', summary: undefined })
  @RequireScope(Scope.READ_TEST_CASES)
  findTitleConflicts(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: TitleConflictQueryDto,
  ) {
    return this.operation.execute({ projectId, title: query.title, excludeId: query.excludeId });
  }
}
