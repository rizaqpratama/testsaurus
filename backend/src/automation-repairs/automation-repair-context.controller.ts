import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Req,
} from '@nestjs/common';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { API_KEY_REQUEST_KEY } from '../common/guards/api-key.guard';
import { AutomationRepairContextService } from './automation-repair-context.service';
import { RepairContextDto } from './dto/automation-repair-review.dto';
@Controller('test-runs/:runId/repair-context')
export class AutomationRepairContextController {
  constructor(private readonly contexts: AutomationRepairContextService) {}
  @Get()
  @RequireScope(Scope.READ_TEST_RUNS, 'TestRun')
  get(@Param('runId', ParseIntPipe) id: number) {
    return this.contexts.get(id);
  }
  @Put()
  @RequireScope(Scope.WRITE_TEST_RUNS, 'TestRun')
  save(
    @Param('runId', ParseIntPipe) id: number,
    @Body() dto: RepairContextDto,
    @Req() req: any,
  ) {
    return this.contexts.save(
      id,
      dto,
      req.user,
      req[API_KEY_REQUEST_KEY]?.scopes,
    );
  }
}
