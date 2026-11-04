import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards
} from '@nestjs/common';
import { AuthGuard } from '../identity/public/auth.guard';
import { ProjectScopeGuard } from '../identity/public/project-scope.guard';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../identity/public/scopes';
import { SuperAdminGuard } from '../identity/public/super-admin.guard';
import { CreateScheduleDto } from './dto/create-schedule.dto';
import { UpdateScheduleDto } from './dto/update-schedule.dto';
import { SchedulerService } from './scheduler.service';

@Controller()
export class SchedulerController {
  constructor(private readonly schedulerService: SchedulerService) {}

  // ─── Global admin routes ───────────────────────────────────────────────────

  @Get('schedules')
  @UseGuards(SuperAdminGuard)
  listGlobal() {
    return this.schedulerService.list();
  }

  @Post('schedules')
  @UseGuards(SuperAdminGuard)
  createGlobal(@Body() dto: CreateScheduleDto) {
    return this.schedulerService.create(dto);
  }

  @Patch('schedules/:id')
  @UseGuards(SuperAdminGuard)
  updateGlobal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateScheduleDto,
  ) {
    return this.schedulerService.update(id, dto);
  }

  @Delete('schedules/:id')
  @UseGuards(SuperAdminGuard)
  removeGlobal(@Param('id', ParseUUIDPipe) id: string) {
    return this.schedulerService.remove(id);
  }

  @Post('schedules/:id/trigger')
  @UseGuards(SuperAdminGuard)
  triggerGlobal(@Param('id', ParseUUIDPipe) id: string) {
    return this.schedulerService.trigger(id);
  }

  @Get('schedules/:id/executions')
  @UseGuards(SuperAdminGuard)
  executionsGlobal(@Param('id', ParseUUIDPipe) id: string) {
    return this.schedulerService.getExecutions(id);
  }

  // ─── Project-scoped routes ─────────────────────────────────────────────────

  @Get('projects/:projectId/schedules')
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  listProject(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.schedulerService.list({ projectId });
  }

  @Post('projects/:projectId/schedules')
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  createProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateScheduleDto,
  ) {
    return this.schedulerService.create({ ...dto, projectId });
  }

  @Patch('projects/:projectId/schedules/:id')
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  updateProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateScheduleDto,
  ) {
    return this.schedulerService.update(id, dto);
  }

  @Delete('projects/:projectId/schedules/:id')
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  removeProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedulerService.remove(id);
  }

  @Post('projects/:projectId/schedules/:id/trigger')
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  triggerProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedulerService.trigger(id);
  }

  @Get('projects/:projectId/schedules/:id/executions')
  @UseGuards(AuthGuard, ProjectScopeGuard)
  @RequireScope(Scope.MANAGE_PROJECT_BACKUPS)
  executionsProject(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedulerService.getExecutions(id);
  }
}
