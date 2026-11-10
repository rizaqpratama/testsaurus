import { Body, Controller, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IdentityPrincipal as User } from '../../../identity/public/identity.types';
import { RequireScope } from '../../../identity/public/require-scope.decorator';
import { Scope } from '../../../identity/public/scopes';
import { CreateEmbeddedScenarioUseCase } from './create-embedded-scenario.use-case';
import { CreateTestCaseDto } from './create-test-case.dto';

@ApiTags('TestCases')
@Controller()
export class CreateEmbeddedScenarioController {
  constructor(private readonly operation: CreateEmbeddedScenarioUseCase) {}

  @Post('projects/:projectId/embedded-scenarios')
  @ApiOperation({ operationId: 'TestCasesController_createEmbedded', summary: undefined })
  @RequireScope(Scope.WRITE_EMBEDDED_SCENARIOS)
  createEmbedded(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestCaseDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ projectId, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
