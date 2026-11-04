import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { ListGlobalSchedulesUseCase } from './list-global-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class ListGlobalSchedulesController {
  constructor(private readonly operation: ListGlobalSchedulesUseCase) {}
  @Get('schedules')
  @ApiOperation({ operationId: 'SchedulerController_listGlobal' })
  @UseGuards(SuperAdminGuard)
  listGlobal() { return this.operation.execute({  }); }
}
