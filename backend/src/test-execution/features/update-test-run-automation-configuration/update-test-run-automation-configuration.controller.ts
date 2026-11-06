import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Patch,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { UpdateTestRunAutomationConfigurationDto } from '../../../test-runs/dto/update-test-run-automation-configuration.dto';
import { UpdateTestRunAutomationConfigurationUseCase } from './update-test-run-automation-configuration.use-case';

@ApiTags('TestRuns')
@Controller()
export class UpdateTestRunAutomationConfigurationController {
  constructor(private readonly operation: UpdateTestRunAutomationConfigurationUseCase) {}

  @Patch('test-runs/:id/automation-configuration')
  @ApiOperation({ operationId: 'TestRunsController_updateAutomationConfiguration', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  updateAutomationConfiguration(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestRunAutomationConfigurationDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
