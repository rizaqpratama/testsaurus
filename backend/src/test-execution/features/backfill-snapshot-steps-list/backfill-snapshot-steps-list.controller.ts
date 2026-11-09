import { Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../../identity/public/super-admin.guard';
import { BackfillSnapshotStepsListUseCase } from './backfill-snapshot-steps-list.use-case';

@ApiTags('TestRuns')
@Controller()
export class BackfillSnapshotStepsListController {
  constructor(private readonly operation: BackfillSnapshotStepsListUseCase) {}

  @Post('test-runs/debug/backfill-snapshot-steps-list')
  @ApiOperation({ operationId: 'TestRunsController_backfillSnapshotStepsList', summary: undefined })
  @UseGuards(SuperAdminGuard)
  backfillSnapshotStepsList() {
    return this.operation.execute({});
  }
}
