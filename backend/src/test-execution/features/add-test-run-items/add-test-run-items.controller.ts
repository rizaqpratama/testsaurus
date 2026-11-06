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
import { AddTestRunItemsDto } from '../../../test-runs/dto/add-test-run-items.dto';
import { AddTestRunItemsUseCase } from './add-test-run-items.use-case';

@ApiTags('TestRuns')
@Controller()
export class AddTestRunItemsController {
  constructor(private readonly operation: AddTestRunItemsUseCase) {}

  @Post('test-runs/:id/items')
  @ApiOperation({ operationId: 'TestRunsController_addItems', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  addItems(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AddTestRunItemsDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ testRunId: id, testCaseIds: dto.testCaseIds, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null }, executionId: dto.executionId });
  }
}
