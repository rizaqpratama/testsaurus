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
import { SyncTestRunSnapshotsDto } from '../../../test-runs/dto/sync-test-run-snapshots.dto';
import { SyncTestRunSnapshotsUseCase } from './sync-test-run-snapshots.use-case';

@ApiTags('TestRuns')
@Controller()
export class SyncTestRunSnapshotsController {
  constructor(private readonly operation: SyncTestRunSnapshotsUseCase) {}

  @Post('test-runs/:id/sync-snapshots')
  @ApiOperation({ operationId: 'TestRunsController_syncSnapshots', summary: undefined })
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  syncSnapshots(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SyncTestRunSnapshotsDto,
    @Req() req: { user?: User },
  ) {
    return this.operation.execute({ id, mode: dto.mode, actor: { id: req.user?.id ?? null, sub: req.user?.auth0Sub ?? null }, executionId: dto.executionId });
  }
}
