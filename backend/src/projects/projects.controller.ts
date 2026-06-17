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
import { ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { CompleteGithubConnectDto } from './dto/complete-github-connect.dto';
import { ValidateGithubProjectDto } from './dto/validate-github-project.dto';
import { SuperAdminGuard } from '../common/guards/super-admin.guard';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { User } from '../users/user.entity';
import { ApiExcludeEndpoint } from '@nestjs/swagger';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  @Get()
  findAll(@Req() req: { user: User }) {
    return this.service.findAll(req.user);
  }

  @Get(':id/stats')
  @RequireScope(Scope.READ_TEST_CASES)
  getStats(@Param('id', ParseIntPipe) id: number) {
    return this.service.getStats(id);
  }

  @Get(':id')
  @RequireScope(Scope.READ_FOLDERS)
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post()
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  create(@Body() dto: CreateProjectDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SuperAdminGuard)
  @ApiExcludeEndpoint()
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }

  @Post(':id/github/connect/start')
  @RequireScope(Scope.WRITE_FOLDERS)
  startGithubConnect(@Param('id', ParseIntPipe) id: number, @Req() req: { user: User }) {
    return this.service.startGithubConnect(id, req.user?.auth0Sub ?? null);
  }

  @Post(':id/github/connect/complete')
  @RequireScope(Scope.WRITE_FOLDERS)
  completeGithubConnect(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CompleteGithubConnectDto,
    @Req() req: { user: User },
  ) {
    return this.service.completeGithubConnect(id, dto, req.user?.auth0Sub ?? null);
  }

  @Post(':id/github/validate')
  @RequireScope(Scope.READ_FOLDERS)
  validateGithub(@Param('id', ParseIntPipe) id: number, @Body() dto: ValidateGithubProjectDto) {
    return this.service.validateGithubConfig(id, dto);
  }

  @Post(':id/github/disconnect')
  @RequireScope(Scope.WRITE_FOLDERS)
  disconnectGithub(@Param('id', ParseIntPipe) id: number) {
    return this.service.disconnectGithub(id);
  }
}
