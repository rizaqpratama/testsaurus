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
import { UpdateCucumberSettingsDto } from './dto/update-cucumber-settings.dto';
import { UpdateBambooSettingsDto } from './dto/update-bamboo-settings.dto';
import { UpdateGithubSettingsDto } from './dto/update-github-settings.dto';
import { SkipAuth } from '../common/decorators/skip-auth.decorator';
import { AllowNewUser } from '../common/decorators/allow-new-user.decorator';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { ALL_SCOPES } from '../common/scopes';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';
import { JwtPayload } from '../common/guards/jwt.strategy';
import { User } from './user.entity';
import { ApiExcludeEndpoint } from '@nestjs/swagger';

@Controller()
export class UsersController {
  constructor(private readonly service: UsersService) {}

  @Post('users/sync')
  @AllowNewUser()
  syncUser(
    @Req() req: { jwtPayload: JwtPayload },
    @Body() dto: Omit<SyncUserDto, 'sub'>,
  ) {
    return this.service.syncUser({ sub: req.jwtPayload.sub, ...dto });
  }

  @Get('users')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  findAll() {
    return this.service.findAll();
  }

  @Patch('users/:id/super-admin')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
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

  @Get('users/me/scopes')
  async getMyScopes(@Req() req: { user: User }): Promise<string[]> {
    const scopes = await this.service.getUserEffectiveScopes(req.user.id);
    return [...scopes];
  }

  @Patch('users/me/jira-settings')
  updateJiraSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateJiraSettingsDto,
  ) {
    return this.service.updateJiraSettings(req.user.id, dto);
  }

  @Patch('users/me/bamboo-settings')
  updateBambooSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateBambooSettingsDto,
  ) {
    return this.service.updateBambooSettings(req.user.id, dto);
  }

  @Patch('users/me/confluence-settings')
  updateConfluenceSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateConfluenceSettingsDto,
  ) {
    return this.service.updateConfluenceSettings(req.user.id, dto);
  }

  @Patch('users/me/cucumber-settings')
  updateCucumberSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateCucumberSettingsDto,
  ) {
    return this.service.updateCucumberSettings(req.user.id, dto);
  }

  @Patch('users/me/github-settings')
  updateGithubSettings(
    @Req() req: { user: User },
    @Body() dto: UpdateGithubSettingsDto,
  ) {
    return this.service.updateGithubSettings(req.user.id, dto);
  }

  @Get('projects/:projectId/members/me')
  @RequireScope(ALL_SCOPES)
  getMyProjectRoles(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Req() req: { user: User },
  ) {
    return this.service.getUserProjectRoles(req.user.id, projectId);
  }

  @Get('projects/:projectId/members')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  getProjectMembers(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.getProjectMembers(projectId);
  }

  @Post('projects/:projectId/members')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  addProjectMember(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body('userId') userId: number,
    @Body('roleIds') roleIds: number[],
  ) {
    return this.service.addProjectMember(projectId, userId, roleIds);
  }

  @Patch('projects/:projectId/members/:userId')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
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
  @ApiExcludeEndpoint()
  removeProjectMember(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('userId', ParseIntPipe) userId: number,
  ) {
    return this.service.removeProjectMember(projectId, userId);
  }
}
