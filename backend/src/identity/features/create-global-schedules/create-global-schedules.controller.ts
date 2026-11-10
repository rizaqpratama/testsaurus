import { Schedule } from '../../../platform/public/scheduler-response.dto';
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CreateScheduleDto } from '../../../platform/public/create-schedule.dto';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { CreateGlobalSchedulesUseCase } from './create-global-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class CreateGlobalSchedulesController {
  constructor(private readonly operation: CreateGlobalSchedulesUseCase) {}
  @Post('schedules')
  @ApiResponse({ status: 201, type: Schedule, isArray: false })
  @ApiOperation({ operationId: 'SchedulerController_createGlobal', summary: undefined })
  @UseGuards(SuperAdminGuard)
  createGlobal(@Body() dto: CreateScheduleDto) { return this.operation.execute({ dto }); }
}
