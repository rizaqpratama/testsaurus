import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { REVIEW_READ_SCOPES } from '../../domain/review/review-queue';
import { PromoteReviewCasesDto } from '../../domain/review/review-query.dto';
import { PromoteTestRunReviewCasesUseCase } from './promote-test-run-review-cases.use-case';

@ApiTags('Review')
@Controller('projects/:projectId')
export class PromoteTestRunReviewCasesController {
  constructor(private readonly operation: PromoteTestRunReviewCasesUseCase) {}

  @Post('test-runs/:runId/review/promote')
  @ApiOperation({ operationId: 'ReviewController_promoteRun', summary: undefined })
  @RequireScope([...REVIEW_READ_SCOPES, Scope.WRITE_TEST_CASES], null, { all: true })
  promoteRun(@Param('projectId', ParseIntPipe) projectId: number, @Param('runId', ParseIntPipe) runId: number,
    @Body() dto: PromoteReviewCasesDto, @Req() req: { user: User }) {
    return this.operation.execute({ projectId, runId, ids: dto.ids, actor: { id: req.user.id, sub: req.user.auth0Sub } });
  }
}
