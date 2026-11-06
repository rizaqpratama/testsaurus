import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { ListTestRunConfigurationBranchesDto } from '../../../test-runs/dto/list-test-run-configuration-branches.dto';
import { ListTestRunAutomationBranchesUseCase } from './list-test-run-automation-branches.use-case';

@ApiTags('TestRuns')
@Controller()
export class ListTestRunAutomationBranchesController {
  constructor(private readonly operation: ListTestRunAutomationBranchesUseCase) {}

  @Get('test-runs/:id/automation-configuration/branches')
  @ApiOperation({ operationId: 'TestRunsController_listAutomationConfigurationBranches', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  listAutomationConfigurationBranches(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: ListTestRunConfigurationBranchesDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, workflowId: query.workflowId, userId: req.user?.id ?? null });
  }
}
