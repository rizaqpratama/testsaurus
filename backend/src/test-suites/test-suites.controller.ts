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
  Req,
} from '@nestjs/common';
import { TestSuitesService } from './test-suites.service';
import { CreateTestSuiteDto } from './dto/create-test-suite.dto';
import { UpdateTestSuiteDto } from './dto/update-test-suite.dto';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { Scope } from '../common/scopes';
import { User } from '../users/user.entity';
import { CompleteGithubConnectDto } from './dto/complete-github-connect.dto';
import { ValidateGithubSuiteDto } from './dto/validate-github-suite.dto';

@Controller('projects/:projectId/test-suites')
export class TestSuitesController {
  constructor(private readonly service: TestSuitesService) {}

  @Get()
  @RequireScope(Scope.READ_FOLDERS)
  findAll(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.findAll(projectId);
  }

  @Get(':id')
  @RequireScope(Scope.READ_FOLDERS)
  findOne(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.findOne(projectId, id);
  }

  @Post()
  @RequireScope(Scope.WRITE_FOLDERS)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateTestSuiteDto,
  ) {
    return this.service.create(projectId, dto);
  }

  @Patch(':id')
  @RequireScope(Scope.WRITE_FOLDERS)
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTestSuiteDto,
  ) {
    return this.service.update(projectId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireScope(Scope.DELETE_FOLDERS)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.remove(projectId, id);
  }

  @Post(':id/github/connect/start')
  @RequireScope(Scope.WRITE_FOLDERS)
  startGithubConnect(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user?: User },
  ) {
    return this.service.startGithubConnect(projectId, id, req.user?.auth0Sub ?? null);
  }

  @Post(':id/github/connect/complete')
  @RequireScope(Scope.WRITE_FOLDERS)
  completeGithubConnect(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CompleteGithubConnectDto,
    @Req() req: { user?: User },
  ) {
    return this.service.completeGithubConnect(projectId, id, dto, req.user?.auth0Sub ?? null);
  }

  @Post(':id/github/validate')
  @RequireScope(Scope.WRITE_FOLDERS)
  validateGithub(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ValidateGithubSuiteDto,
  ) {
    return this.service.validateGithubConfig(projectId, id, dto);
  }

  @Post(':id/github/disconnect')
  @RequireScope(Scope.WRITE_FOLDERS)
  disconnectGithub(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.disconnectGithub(projectId, id);
  }
}
