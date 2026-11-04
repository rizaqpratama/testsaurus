import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateScheduleDto } from '../../../platform/public/create-schedule.dto';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { CreateGlobalSchedulesUseCase } from './create-global-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class CreateGlobalSchedulesController {
  constructor(private readonly operation: CreateGlobalSchedulesUseCase) {}
  @Post('schedules')
  @ApiOperation({ operationId: 'SchedulerController_createGlobal' })
  @UseGuards(SuperAdminGuard)
  createGlobal(@Body() dto: CreateScheduleDto) { return this.operation.execute({ dto }); }
}
