import { Controller, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SuperAdminGuard } from '../../public/super-admin.guard';
import { TriggerGlobalSchedulesUseCase } from './trigger-global-schedules.use-case';

@ApiTags('Scheduler')
@Controller()
export class TriggerGlobalSchedulesController {
  constructor(private readonly operation: TriggerGlobalSchedulesUseCase) {}
  @Post('schedules/:id/trigger')
  @ApiOperation({ operationId: 'SchedulerController_triggerGlobal' })
  @UseGuards(SuperAdminGuard)
  triggerGlobal(@Param('id', ParseUUIDPipe) id: string) { return this.operation.execute({ id }); }
}
