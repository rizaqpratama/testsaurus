import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Scope } from '../common/scopes';
import { RequireScope } from '../common/decorators/require-scope.decorator';
import { ProjectJobPlansService } from './project-job-plans.service';
import {
  CreateProjectJobPlanDto,
  ImportProjectJobPlanDto,
  UpdateProjectJobPlanDto,
} from './dto/job-plan.dto';

@ApiTags('project-job-plans')
@Controller('projects/:projectId/job-plans')
export class ProjectJobPlansController {
  constructor(private readonly service: ProjectJobPlansService) {}

  @Get()
  @RequireScope(Scope.READ_FOLDERS)
  list(@Param('projectId', ParseIntPipe) projectId: number) {
    return this.service.findAll(projectId);
  }

  @Get(':id')
  @RequireScope(Scope.READ_FOLDERS)
  getOne(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.findOne(projectId, id);
  }

  @Get(':id/export')
  @RequireScope(Scope.READ_FOLDERS)
  @Header('Content-Type', 'text/yaml; charset=utf-8')
  export(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.exportYaml(projectId, id);
  }

  @Post()
  @RequireScope(Scope.WRITE_FOLDERS)
  create(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateProjectJobPlanDto,
  ) {
    return this.service.create(projectId, dto);
  }

  @Post('import')
  @RequireScope(Scope.WRITE_FOLDERS)
  importPlan(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ImportProjectJobPlanDto,
  ) {
    return this.service.import(projectId, dto);
  }

  @Patch(':id')
  @RequireScope(Scope.WRITE_FOLDERS)
  update(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProjectJobPlanDto,
  ) {
    return this.service.update(projectId, id, dto);
  }

  @Delete(':id')
  @RequireScope(Scope.DELETE_FOLDERS)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.service.remove(projectId, id);
  }
}
