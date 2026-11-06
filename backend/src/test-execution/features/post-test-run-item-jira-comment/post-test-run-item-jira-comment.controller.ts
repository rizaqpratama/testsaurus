import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { PostJiraCommentDto } from '../../../test-runs/dto/post-jira-comment.dto';
import { PostTestRunItemJiraCommentUseCase } from './post-test-run-item-jira-comment.use-case';

@ApiTags('TestRuns')
@Controller()
export class PostTestRunItemJiraCommentController {
  constructor(private readonly operation: PostTestRunItemJiraCommentUseCase) {}

  @Post('test-run-items/:id/jira-comment')
  @ApiOperation({ operationId: 'TestRunsController_postJiraComment', summary: undefined })
  @RequireScope(Scope.EXECUTE_TEST_RUNS, 'TestRunItem')
  postJiraComment(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PostJiraCommentDto,
    @Req() req: { user: User },
  ) {
    return this.operation.execute({ itemId: id, dto, actorId: req.user.id });
  }
}
