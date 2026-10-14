import { Body, Controller, Get, Param, ParseIntPipe, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../common/guards/auth.guard';
import { ProjectScopeGuard } from '../common/guards/project-scope.guard';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { AutomationRepairSettingsService } from './automation-repair-settings.service';
import { UpdateAutomationRepairSettingsDto } from './dto/update-automation-repair-settings.dto';

@Controller('projects/:projectId/automation-repair-settings')
@UseGuards(AuthGuard, ProjectScopeGuard)
export class AutomationRepairSettingsController {
  constructor(private readonly settings: AutomationRepairSettingsService) {}
  @Get()
  @RequireScope(Scope.READ_TEST_RUNS)
  get(@Param('projectId', ParseIntPipe) projectId: number) { return this.settings.get(projectId); }
  @Put()
  @RequireScope(Scope.WRITE_TEST_RUNS)
  update(@Param('projectId', ParseIntPipe) projectId: number, @Body() dto: UpdateAutomationRepairSettingsDto, @Req() request: { user: { id: number } }) {
    return this.settings.update(projectId, dto, request.user.id);
  }
}
