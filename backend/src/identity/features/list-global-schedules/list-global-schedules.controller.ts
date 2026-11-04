import { Schedule } from '../../../platform/public/scheduler-response.dto';
import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { ListGlobalSchedulesUseCase } from './list-global-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class ListGlobalSchedulesController {
  constructor(private readonly operation: ListGlobalSchedulesUseCase) {}
  @Get('schedules')
  @ApiResponse({ status: 200, type: Schedule, isArray: true })
  @ApiOperation({ operationId: 'SchedulerController_listGlobal', summary: undefined })
  @UseGuards(SuperAdminGuard)
  listGlobal() { return this.operation.execute({  }); }
}
