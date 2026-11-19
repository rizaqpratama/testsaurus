import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { parseReviewQueue, REVIEW_READ_SCOPES } from '../../domain/review/review-queue';
import { ReviewQueryDto } from '../../domain/review/review-query.dto';
import { ListReviewAnomalyCasesUseCase } from './list-review-anomaly-cases.use-case';

@ApiTags('Review')
@Controller('projects/:projectId')
export class ListReviewAnomalyCasesController {
  constructor(private readonly operation: ListReviewAnomalyCasesUseCase) {}

  @Get('review-anomaly/:queue')
  @ApiOperation({ operationId: 'ReviewController_list', summary: undefined })
  @RequireScope(REVIEW_READ_SCOPES, null, { all: true })
  list(@Param('projectId', ParseIntPipe) projectId: number, @Param('queue') queue: string, @Query() query: ReviewQueryDto) {
    return this.operation.execute({ projectId, queue: parseReviewQueue(queue), query });
  }
}
