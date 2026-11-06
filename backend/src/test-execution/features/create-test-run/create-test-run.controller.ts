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
import { CreateTestRunDto } from '../../../test-runs/dto/create-test-run.dto';
import { CreateTestRunUseCase } from './create-test-run.use-case';

@ApiTags('TestRuns')
@Controller()
export class CreateTestRunController {
  constructor(private readonly operation: CreateTestRunUseCase) {}

  @Post('projects/:projectId/test-runs')
  @ApiOperation({ operationId: 'TestRunsController_create', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestRunDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ projectId, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
