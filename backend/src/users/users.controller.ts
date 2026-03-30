import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
  UseGuards,
  Req,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { SyncUserDto } from './dto/sync-user.dto';
import { UpdateJiraSettingsDto } from './dto/update-jira-settings.dto';
import { UpdateConfluenceSettingsDto } from './dto/update-confluence-settings.dto';
import { SkipAuth } from '../common/decorators/skip-auth.decorator';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';
import { User } from './user.entity';

@Controller()
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Post('users/sync')
  @SkipAuth()
  syncUser(@Body() dto: SyncUserDto) {
    return this.service.syncUser(dto);
  }

  @Get('users')
  @UseGuards(SuperAdminGuard)
  findAll() {
    return this.service.findAll();
  }

  @Patch('users/:id/super-admin')
  @UseGuards(SuperAdminGuard)
  updateSuperAdmin(
    @Param('id', ParseIntPipe) id: number,
    @Body('isSuperAdmin') isSuperAdmin: boolean,
  ) {
    return this.service.updateSuperAdmin(id, isSuperAdmin);
  }

  @Get('users/me')
  getMe(@Req() req: { user: User }) {
    return this.service.getMe(req.user.id);
  }

  @Patch('users/me/jira-settings')
  updateJiraSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateJiraSettingsDto,
  ) {
    return this.service.updateJiraSettings(req.user.id, dto);
  }

  @Patch('users/me/confluence-settings')
  updateConfluenceSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateConfluenceSettingsDto,
  ) {
    return this.service.updateConfluenceSettings(req.user.id, dto);
  }

  @Get('projects/:projectId/members/me')
  getMyProjectRoles(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.service.getUserProjectRoles(req.user.id, projectId);
  }

  @Get('projects/:projectId/members')
  @UseGuards(SuperAdminGuard)
  getProjectMembers(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.getProjectMembers(projectId);
  }

  @Post('projects/:projectId/members')
  @UseGuards(SuperAdminGuard)
  addProjectMember(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body('userId') userId: number,
    @Body('roleIds') roleIds: number[],
  ) {
    return this.service.addProjectMember(projectId, userId, roleIds);
  }

  @Patch('projects/:projectId/members/:userId')
  @UseGuards(SuperAdminGuard)
  updateMemberRoles(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Body('roleIds') roleIds: number[],
  ) {
    return this.service.updateMemberRoles(projectId, userId, roleIds);
  }

  @Delete('projects/:projectId/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SuperAdminGuard)
  removeProjectMember(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.service.removeProjectMember(projectId, userId);
  }
}
