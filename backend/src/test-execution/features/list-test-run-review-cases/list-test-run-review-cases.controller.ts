import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { REVIEW_READ_SCOPES } from '../../domain/review/review-queue';
import { ReviewQueryDto } from '../../domain/review/review-query.dto';
import { ListTestRunReviewCasesUseCase } from './list-test-run-review-cases.use-case';

@ApiTags('Review')
@Controller('projects/:projectId')
export class ListTestRunReviewCasesController {
  constructor(private readonly operation: ListTestRunReviewCasesUseCase) {}

  @Get('test-runs/:runId/review')
  @ApiOperation({ operationId: 'ReviewController_runReview', summary: undefined })
  @RequireScope(REVIEW_READ_SCOPES, null, { all: true })
  runReview(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query() query: ReviewQueryDto) {
    return this.operation.execute({ projectId, runId, query });
  }
}
