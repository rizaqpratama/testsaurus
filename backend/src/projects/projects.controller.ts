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
import { SuperAdminGuard } from '../identity/public/super-admin.guard';
import { RequireScope } from '../identity/public/require-scope.decorator';
import { Scope } from '../common/scopes';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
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

}
