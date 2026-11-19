import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GithubDispatchSchedules } from '../../domain/github-dispatch-schedules';
import { TestRunReader } from '../../domain/test-run-reader';
import { RemoveTestRunUseCase } from './remove-test-run.use-case';

@ApiTags('TestRuns')
@Controller()
export class RemoveTestRunController {
  constructor(
    private readonly operation: RemoveTestRunUseCase,
    private readonly reader: TestRunReader,
    private readonly schedules: GithubDispatchSchedules,
  ) {}

  @Delete('test-runs/:id')
  @ApiOperation({ operationId: 'TestRunsController_remove', summary: undefined })
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_TEST_RUNS, 'TestRun')
  async remove(@Param('id', ParseIntPipe) id: number, @Req() req: { user?: User }) {
    const run = await this.reader.findOne(id);
    await this.schedules.removeForTestRun(id, run.projectId);
    return this.operation.execute({ id, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
