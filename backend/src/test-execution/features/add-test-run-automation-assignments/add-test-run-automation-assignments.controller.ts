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
import { AddTestRunAutomationAssignmentsDto } from './add-test-run-automation-assignments.dto';
import { AddTestRunAutomationAssignmentsUseCase } from './add-test-run-automation-assignments.use-case';

@ApiTags('TestRuns')
@Controller()
export class AddTestRunAutomationAssignmentsController {
  constructor(private readonly operation: AddTestRunAutomationAssignmentsUseCase) {}

  @Post('test-runs/:id/automation-configuration/assignments')
  @ApiOperation({ operationId: 'TestRunsController_addAutomationAssignments', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  addAutomationAssignments(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AddTestRunAutomationAssignmentsDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
