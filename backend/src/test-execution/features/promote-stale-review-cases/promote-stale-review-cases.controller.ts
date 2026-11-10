import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { REVIEW_READ_SCOPES } from '../../domain/review/review-queue';
import { PromoteReviewCasesDto } from '../../domain/review/review-query.dto';
import { PromoteStaleReviewCasesUseCase } from './promote-stale-review-cases.use-case';

@ApiTags('Review')
@Controller('projects/:projectId')
export class PromoteStaleReviewCasesController {
  constructor(private readonly operation: PromoteStaleReviewCasesUseCase) {}

  @Post('review-anomaly/stale/promote')
  @ApiOperation({ operationId: 'ReviewController_promote', summary: undefined })
  @RequireScope([...REVIEW_READ_SCOPES, Scope.WRITE_TEST_CASES], null, { all: true })
  promote(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: PromoteReviewCasesDto, @Req() req: { user: User }) {
    return this.operation.execute({ projectId, ids: dto.ids, actor: { id: req.user.id, sub: req.user.auth0Sub } });
  }
}
