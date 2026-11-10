import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { REVIEW_READ_SCOPES } from '../../domain/review/review-queue';
import { ReviewQueryDto } from '../../domain/review/review-query.dto';
import { ListTestRunInvalidGherkinCasesUseCase } from './list-test-run-invalid-gherkin-cases.use-case';

@ApiTags('Review')
@Controller('projects/:projectId')
export class ListTestRunInvalidGherkinCasesController {
  constructor(private readonly operation: ListTestRunInvalidGherkinCasesUseCase) {}

  @Get('test-runs/:runId/review/invalid-gherkin')
  @ApiOperation({ operationId: 'ReviewController_runInvalidGherkin', summary: undefined })
  @RequireScope(REVIEW_READ_SCOPES, null, { all: true })
  runInvalidGherkin(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query() query: ReviewQueryDto) {
    return this.operation.execute({ projectId, runId, query });
  }
}
