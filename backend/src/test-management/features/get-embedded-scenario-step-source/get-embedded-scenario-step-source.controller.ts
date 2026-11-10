import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { GetEmbeddedScenarioStepSourceUseCase } from './get-embedded-scenario-step-source.use-case';

@ApiTags('TestCases')
@Controller()
export class GetEmbeddedScenarioStepSourceController {
  constructor(private readonly operation: GetEmbeddedScenarioStepSourceUseCase) {}

  /**
   * Embedded scenarios for expanding `call("...")` steps in run screens. Includes
   * ones in Trash: a build that is running or finished must keep its sub-steps.
   */
  @Get('projects/:projectId/embedded-scenarios/step-source')
  @ApiOperation({ operationId: 'TestCasesController_embeddedStepSource', summary: undefined })
  @RequireScope(Scope.READ_EMBEDDED_SCENARIOS)
  embeddedStepSource(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.operation.execute({ projectId });
  }
}
