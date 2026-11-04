import { Controller, Delete, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { RemoveGlobalSchedulesUseCase } from './remove-global-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class RemoveGlobalSchedulesController {
  constructor(private readonly operation: RemoveGlobalSchedulesUseCase) {}
  @Delete('schedules/:id')
  @ApiOperation({ operationId: 'SchedulerController_removeGlobal' })
  @UseGuards(SuperAdminGuard)
  removeGlobal(@Param('id', ParseUUIDPipe) id: string) { return this.operation.execute({ id }); }
}
