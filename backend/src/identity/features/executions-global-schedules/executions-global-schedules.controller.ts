import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { ExecutionsGlobalSchedulesUseCase } from './executions-global-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class ExecutionsGlobalSchedulesController {
  constructor(private readonly operation: ExecutionsGlobalSchedulesUseCase) {}
  @Get('schedules/:id/executions')
  @ApiOperation({ operationId: 'SchedulerController_executionsGlobal' })
  @UseGuards(SuperAdminGuard)
  executionsGlobal(@Param('id', ParseUUIDPipe) id: string) { return this.operation.execute({ id }); }
}
