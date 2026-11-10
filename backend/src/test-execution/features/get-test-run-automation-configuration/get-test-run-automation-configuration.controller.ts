import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetTestRunAutomationConfigurationUseCase } from './get-test-run-automation-configuration.use-case';

@ApiTags('TestRuns')
@Controller()
export class GetTestRunAutomationConfigurationController {
  constructor(private readonly operation: GetTestRunAutomationConfigurationUseCase) {}

  @Get('test-runs/:id/automation-configuration')
  @ApiOperation({ operationId: 'TestRunsController_getAutomationConfiguration', summary: undefined })
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  getAutomationConfiguration(@Param('id', ParseIntPipe) id: number) {
    return this.operation.execute({ id });
  }
}
