import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req } from '@nestjs/common';
import type { ReviewQueue } from '@testsaurus/shared';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { PromoteReviewCasesDto, ReviewQueryDto } from './review-query.dto';
import { ReviewService } from './review.service';

const READ_SCOPES = [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS];

@Controller('projects/:projectId')
export class ReviewController {
  constructor(private readonly service: ReviewService) {}

  @Get('test-runs/:runId/review')
  @RequireScope(READ_SCOPES, null, { all: true })
  runReview(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query() query: ReviewQueryDto) {
    return this.service.list(projectId, 'stale', query, runId);
  }

  @Get('test-runs/:runId/review/invalid-gherkin')
  @RequireScope(READ_SCOPES, null, { all: true })
  runInvalidGherkin(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number, @Query() query: ReviewQueryDto) {
    return this.service.listInvalidGherkin(projectId, runId, query);
  }

  @Post('test-runs/:runId/review/promote')
  @RequireScope([...READ_SCOPES, Scope.WRITE_TEST_CASES], null, { all: true })
  promoteRun(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number,
    @Body() dto: PromoteReviewCasesDto, @Req() req: { user: User }) {
    return this.service.promote(projectId, dto.ids, { id: req.user.id, sub: req.user.auth0Sub }, runId);
  }

  @Get('review-anomaly/:queue')
  @RequireScope(READ_SCOPES, null, { all: true })
  list(@Param('projectId', ParseIntPipe) projectId: number, @Param('queue') queue: string, @Query() query: ReviewQueryDto) {
    return this.service.list(projectId, this.queue(queue), query);
  }

  @Get('review-anomaly/:queue/cases/:caseId/runs')
  @RequireScope(READ_SCOPES, null, { all: true })
  runs(@Param('projectId', ParseIntPipe) projectId: number, @Param('queue') queue: string, @Param('caseId', ParseIntPipe) caseId: number, @Query() query: ReviewQueryDto) {
    return this.service.listRuns(projectId, caseId, this.queue(queue), query);
  }

  @Post('review-anomaly/stale/promote')
  @RequireScope([...READ_SCOPES, Scope.WRITE_TEST_CASES], null, { all: true })
  promote(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: PromoteReviewCasesDto, @Req() req: { user: User }) {
    return this.service.promote(projectId, dto.ids, { id: req.user.id, sub: req.user.auth0Sub });
  }

  private queue(value: string): ReviewQueue {
    if (value !== 'stale' && value !== 'multiple-measured-runs') throw new BadRequestException('Unknown review queue');
    return value;
  }
}
