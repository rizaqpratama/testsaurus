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
import { UpdateTestRunDto } from '../../../test-runs/dto/update-test-run.dto';
import { UpdateTestRunUseCase } from './update-test-run.use-case';

@ApiTags('TestRuns')
@Controller()
export class UpdateTestRunController {
  constructor(private readonly operation: UpdateTestRunUseCase) {}

  @Patch('test-runs/:id')
  @ApiOperation({ operationId: 'TestRunsController_update', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestRunDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, dto, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null } });
  }
}
