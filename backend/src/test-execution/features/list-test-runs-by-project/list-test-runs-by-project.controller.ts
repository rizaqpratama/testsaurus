import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { QueryTestRunDto } from '../../../test-runs/dto/query-test-run.dto';
import { ListTestRunsByProjectUseCase } from './list-test-runs-by-project.use-case';

@ApiTags('TestRuns')
@Controller()
export class ListTestRunsByProjectController {
  constructor(private readonly operation: ListTestRunsByProjectUseCase) {}

  @Get('projects/:projectId/test-runs')
  @ApiOperation({ operationId: 'TestRunsController_findByProject', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS)
  findByProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Query() query: QueryTestRunDto,
  ) {
    return this.operation.execute({ projectId, query });
  }
}
