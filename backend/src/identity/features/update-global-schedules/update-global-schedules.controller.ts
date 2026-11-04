import { Schedule } from '../../../platform/public/scheduler-response.dto';
import { Body, Controller, Param, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UpdateScheduleDto } from '../../../platform/public/update-schedule.dto';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { UpdateGlobalSchedulesUseCase } from './update-global-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class UpdateGlobalSchedulesController {
  constructor(private readonly operation: UpdateGlobalSchedulesUseCase) {}
  @Patch('schedules/:id')
  @ApiResponse({ status: 200, type: Schedule, isArray: false })
  @ApiOperation({ operationId: 'SchedulerController_updateGlobal', summary: undefined })
  @UseGuards(SuperAdminGuard)
  updateGlobal(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateScheduleDto) { return this.operation.execute({ id, dto }); }
}
