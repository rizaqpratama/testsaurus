import { ScheduleExecution } from '../../../platform/public/scheduler-response.dto';
import { Controller, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { TriggerGlobalSchedulesUseCase } from './trigger-global-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class TriggerGlobalSchedulesController {
  constructor(private readonly operation: TriggerGlobalSchedulesUseCase) {}
  @Post('schedules/:id/trigger')
  @ApiResponse({ status: 201, type: ScheduleExecution, isArray: false })
  @ApiOperation({ operationId: 'SchedulerController_triggerGlobal', summary: undefined })
  @UseGuards(SuperAdminGuard)
  triggerGlobal(@Param('id', ParseUUIDPipe) id: string) { return this.operation.execute({ id }); }
}
