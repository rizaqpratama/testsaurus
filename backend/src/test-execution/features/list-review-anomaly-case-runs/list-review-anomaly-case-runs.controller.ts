import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { parseReviewQueue, REVIEW_READ_SCOPES } from '../../domain/review/review-queue';
import { ReviewQueryDto } from '../../domain/review/review-query.dto';
import { ListReviewAnomalyCaseRunsUseCase } from './list-review-anomaly-case-runs.use-case';

@ApiTags('Review')
@Controller('projects/:projectId')
export class ListReviewAnomalyCaseRunsController {
  constructor(private readonly operation: ListReviewAnomalyCaseRunsUseCase) {}

  @Get('review-anomaly/:queue/cases/:caseId/runs')
  @ApiOperation({ operationId: 'ReviewController_runs', summary: undefined })
  @RequireScope(REVIEW_READ_SCOPES, null, { all: true })
  runs(@Param('projectId', ParseIntPipe) projectId: number, @Param('queue') queue: string, @Param('caseId', ParseIntPipe) caseId: number, @Query() query: ReviewQueryDto) {
    return this.operation.execute({ projectId, caseId, queue: parseReviewQueue(queue), query });
  }
}
